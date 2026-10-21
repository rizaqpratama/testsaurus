import { classifyProviderError, decodeFailure } from './provider-failure.mjs';
import { StringDecoder } from 'node:string_decoder';
import { resolve } from 'node:path';

export function createOpenCodeCollector({ provider, model, onEvent, images = [], cwd = '/' } = {}) {
  let pending = '', bytes = 0, invalid = null, failure = null, sessionId = null, final = null, text = '';
  let usage = null, usageInvalid = false;
  let terminalSeen = false;
  let finishReason = null;
  const reject = reason => { invalid ??= reason; };
  const decoder = new StringDecoder('utf8');
  const textParts = new Set();
  const requests = new Set(), measured = new Map(), steps = new Set(), tools = new Set();
  let requestCount = 0, toolCount = 0;
  const validCount = value => Number.isSafeInteger(value) && value >= 0;
  function addUsage(value) {
    if (!['inputTokens','outputTokens','cachedInputTokens','cacheWriteTokens'].every(k => validCount(value[k]))
      || value.cachedInputTokens + value.cacheWriteTokens > value.inputTokens
      || (value.reasoningTokens ?? 0) + (value.textOutputTokens ?? 0) > value.outputTokens
      || ['reasoningTokens','textOutputTokens'].some(k => value[k] !== undefined && (!validCount(value[k]) || value[k] > value.outputTokens))) {
      usageInvalid = true; return;
    }
    const first = !usage;
    usage ??= { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, model,
      maxContextTokens: 0, requestCount: 0, accounting: { source: 'opencode_provider', coverage: 'partial' } };
    for (const key of ['inputTokens','outputTokens','cachedInputTokens','cacheWriteTokens']) usage[key] += value[key];
    for (const key of ['reasoningTokens','textOutputTokens']) {
      if (value[key] === undefined) delete usage[key];
      else if (first || usage[key] !== undefined) usage[key] = (usage[key] ?? 0) + value[key];
    }
    usage.requestCount++;
    usage.maxContextTokens = Math.max(usage.maxContextTokens, value.inputTokens);
    if (Object.entries(usage).some(([k,v]) => typeof v === 'number' && !validCount(v))) usageInvalid = true;
  }
  function consume(line) {
    if (!line.trim()) return;
    let event; try { event = JSON.parse(line); } catch { reject('malformed_event'); return; }
    if (!event || typeof event !== 'object' || Array.isArray(event)) { reject('malformed_event'); return; }
    if (event.type === 'repair_provider_request') {
      if (event.provider !== provider || event.model !== model || typeof event.requestId !== 'string') { usageInvalid = true; return; }
      if (!requests.has(event.requestId)) { requests.add(event.requestId); requestCount++; }
      return;
    }
    if (event.type === 'repair_provider_usage') {
      const value = event.usage;
      if (event.provider !== provider || event.model !== model || !value
        || !['inputTokens','outputTokens','cachedInputTokens','cacheWriteTokens'].every(k => Number.isSafeInteger(value[k]) && value[k] >= 0)
        || value.cachedInputTokens + value.cacheWriteTokens > value.inputTokens) { usageInvalid = true; return; }
      if (event.requestId !== undefined) {
        if (typeof event.requestId !== 'string' || event.requestId.length > 200) { usageInvalid = true; return; }
        const prior = measured.get(event.requestId);
        if (prior) { if (prior !== JSON.stringify(value)) usageInvalid = true; return; }
        measured.set(event.requestId, JSON.stringify(value));
      }
      addUsage(value);
      return;
    }
    if (event.sessionID) {
      if(typeof event.sessionID!=='string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(event.sessionID)){reject('invalid_session');return;}
      if (sessionId && sessionId !== event.sessionID) { reject('mixed_sessions'); return; }
      sessionId = event.sessionID;
    }
    const part = event.part;
    if (terminalSeen && ['step_start','text','tool_use','step_finish'].includes(event.type)) reject('events_after_completion');
    if (event.type === 'step_start') { text = ''; final = null; textParts.clear(); if (provider === 'opencode') requestCount++; }
    if (event.type === 'text' && typeof part?.text === 'string') {
      if (textParts.has(part.id)) { reject('duplicate_text'); return; }
      textParts.add(part.id); text += part.text;
      if (text.length > 100_000) { reject('report_too_large'); text = text.slice(0,100_001); }
    }
    if (event.type === 'step_finish') {
      finishReason = ['stop','length','tool-calls','content-filter','error','other','unknown'].includes(part?.reason) ? part.reason : 'unknown';
      const tokens = part?.tokens, cache = tokens?.cache;
      if (provider === 'opencode' && typeof part?.id === 'string') {
        if (steps.has(part.id)) return;
        steps.add(part.id);
      }
      if (provider === 'opencode' && tokens && Number.isSafeInteger(tokens.input) && tokens.input >= 0
        && Number.isSafeInteger(tokens.output) && tokens.output >= 0
        && Number.isSafeInteger(cache?.read ?? 0) && (cache?.read ?? 0) >= 0
        && Number.isSafeInteger(cache?.write ?? 0) && (cache?.write ?? 0) >= 0
        && validCount(tokens.reasoning ?? 0)) {
        // Pinned OpenCode exposes uncached input and text-only output separately.
        addUsage({ inputTokens: tokens.input + (cache?.read ?? 0) + (cache?.write ?? 0),
          outputTokens: tokens.output + (tokens.reasoning ?? 0), cachedInputTokens: cache?.read ?? 0,
          cacheWriteTokens: cache?.write ?? 0, textOutputTokens: tokens.output,
          ...(tokens.reasoning === undefined ? {} : { reasoningTokens: tokens.reasoning }) });
      } else if (provider === 'opencode' && tokens) usageInvalid = true;
    }
    if (event.type === 'step_finish' && part?.reason === 'stop') {
      terminalSeen = true;
      if (final !== null) reject('duplicate_completion');
      final = text;
    }
    if (event.type === 'error') {
      failure = decodeFailure(event.error?.data?.responseHeaders?.['x-testsaurus-failure'])
        ?? classifyProviderError(event.error);
      const detail = [failure.status && `HTTP ${failure.status}`, failure.errorType, failure.errorMessage,
        failure.requestId && `request ${failure.requestId}`, failure.cfRay && `Cloudflare ${failure.cfRay}`,
        Number.isSafeInteger(failure.retryAfterMs) && `retry after ${failure.retryAfterMs}ms`].filter(Boolean).join(' · ');
      onEvent?.({ kind: 'error', text: `Provider ended: ${failure.kind}${detail ? ` (${detail})` : ''}` });
    }
    if (event.type === 'tool_use' && /^[a-zA-Z0-9_]{1,80}$/.test(part?.tool ?? '')) {
      const toolId = part.callID ?? part.id;
      if (toolId && tools.has(toolId)) return;
      if (toolId) tools.add(toolId);
      toolCount++;
      const path=part.state?.input?.filePath;
      const imageRead=part.tool==='read' && part.state?.status==='completed' && typeof path==='string'
        && images.some(image=>resolve(cwd,image)===resolve(cwd,path));
      onEvent?.({ kind: 'tool', tool: part.tool, status: part.state?.status === 'completed' ? 'completed' : 'failed',
        ...(imageRead?{evidenceImageRead:true}:{}) });
    }
  }
  return {
    push(chunk) {
      pending += decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      let newline;
      while ((newline = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0,newline); pending = pending.slice(newline+1);
        bytes = Buffer.byteLength(line); if (bytes > 600_000) reject('event_too_large'); else consume(line);
      }
      if (pending.length > 600_000) { pending = ''; reject('event_too_large'); }
    },
    end() { pending+=decoder.end();if (pending.trim()) { reject('truncated_event'); pending = ''; } },
    get report() { return invalid || failure || !final?.trim() ? null : final; },
    get diagnostics() { return { reason: invalid ?? (!terminalSeen ? (finishReason === 'length' ? 'output_limit' : 'missing_completion') : !final?.trim() ? 'empty_report' : null), finishReason, reportCharacters: text.length }; },
    get metrics() { return { requestCount, toolCount }; },
    get failure() { return failure; },
    get usage() { return usageInvalid ? null : usage; },
    get sessionId() { return sessionId; },
  };
}
