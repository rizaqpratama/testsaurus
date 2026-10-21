import { createCursor } from 'cursor-opencode-provider';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { DEEPSEEK_API_BASE, DEEPSEEK_MODEL, OPENCODE_FREE_MODEL, OPENCODE_FREE_API_BASE } from './deepseek.mjs';
import { APICallError } from '@ai-sdk/provider';
import { classifyProviderError, encodeFailure } from './provider-failure.mjs';

function terminalError(error) {
  // OpenCode 1.19 retries even nonretryable 5xx and message patterns. A fixed
  // nonretryable envelope preserves typed provenance without rearming that loop.
  return new APICallError({ message: 'Agent provider request ended', url: 'repair://provider',
    requestBodyValues: {}, statusCode: 400, isRetryable: false,
    responseHeaders: { 'x-should-retry': 'false', 'x-testsaurus-failure': encodeFailure(classifyProviderError(error)) } });
}
function emit(value) { process.stdout.write(JSON.stringify(value) + '\n'); }
function usageFor(provider, model, part) {
  const raw = part.providerMetadata?.cursor;
  const inputTokens = provider === 'cursor' ? raw?.inputTokensRaw : part.usage?.inputTokens?.total;
  const outputTokens = provider === 'cursor' ? raw?.outputTokensRaw : part.usage?.outputTokens?.total;
  const cachedInputTokens = provider === 'cursor' ? raw?.cacheReadRaw : part.usage?.inputTokens?.cacheRead;
  const cacheWriteTokens = provider === 'cursor' ? raw?.cacheWriteRaw : part.usage?.inputTokens?.cacheWrite ?? 0;
  if (![inputTokens, outputTokens, cachedInputTokens, cacheWriteTokens].every(v => Number.isSafeInteger(v) && v >= 0)
    || cachedInputTokens + cacheWriteTokens > inputTokens) return null;
  return { inputTokens, outputTokens, cachedInputTokens, cacheWriteTokens, model,
    accounting: { source: 'opencode_provider', coverage: 'partial' } };
}

/** AI SDK provider consumed by OpenCode. It never runs a local Cursor agent. */
export function createRepairProvider(options) {
  const provider = options.name;
  if (!['cursor', 'google', 'deepseek', 'opencode'].includes(provider)) throw new Error('Unsupported repair provider');
  const sdk = provider === 'cursor' ? createCursor({ ...options, retry: { maxAttempts: 1 } })
    : ['deepseek','opencode'].includes(provider) ? createDeepSeek({ apiKey: provider==='opencode'?'public':options.apiKey, baseURL: provider==='opencode'?OPENCODE_FREE_API_BASE:DEEPSEEK_API_BASE, fetch: options.fetch })
      : createGoogleGenerativeAI(options);
  return { languageModel(model) {
    if (provider === 'opencode' && model !== OPENCODE_FREE_MODEL) throw new Error('Unsupported OpenCode free repair model');
    if (provider === 'deepseek' && model !== DEEPSEEK_MODEL) throw new Error('Unsupported DeepSeek repair model');
    const original = sdk.languageModel(model);
    return wrapRepairModel(original, { provider, model });
  } };
}

export function wrapRepairModel(original, { provider, model, write = emit }) {
    return new Proxy(original, { get(target, property) {
      if (property === 'doStream') return async (input) => {
        try {
          const result = await target.doStream(input);
          const reader = result.stream.getReader();
          let ended = false;
          return { ...result, stream: new ReadableStream({
            async pull(controller) {
              if(ended)return;
              try {
                const next = await reader.read();
                if(ended)return;
                if(next.done){ended=true;controller.close();reader.releaseLock();return;}
                const part = next.value;
                if (part.type === 'error') {
                  controller.enqueue({ ...part, error: terminalError(part.error) });
                  ended=true;await reader.cancel();controller.close();reader.releaseLock();return;
                }
                if (part.type === 'finish') {
                  const usage = usageFor(provider, model, part);
                  if (usage) write({ type: 'repair_provider_usage', provider, model, usage });
                }
                controller.enqueue(part);
              } catch (error) {
                if(!ended){ended=true;controller.enqueue({type:'error',error:terminalError(error)});controller.close();reader.releaseLock();}
              }
            },
            async cancel(reason) {
              if(ended)return;
              ended=true;
              try {await reader.cancel(reason);}finally{reader.releaseLock();}
            },
          },{highWaterMark:0}) };
        } catch (error) { throw terminalError(error); }
      };
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    } });
}
