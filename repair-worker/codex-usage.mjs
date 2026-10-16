import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export function normalizeTokenUsage(value) {
  if (!value || !['input_tokens', 'cached_input_tokens', 'output_tokens'].every((key) => Number.isSafeInteger(value[key]) && value[key] >= 0)
    || value.cached_input_tokens > value.input_tokens) return null;
  return { inputTokens: value.input_tokens, cachedInputTokens: value.cached_input_tokens, outputTokens: value.output_tokens };
}

/** Parse metrics before the bounded command log fills; never retain command contents. */
export function createCodexEventCollector({ onEvent } = {}) {
  let pending = '', dropping = false, sessionId = null, usage = null;
  function line(text) {
    try {
      const event = JSON.parse(text);
      if (event.type === 'thread.started' && typeof event.thread_id === 'string') sessionId = event.thread_id.slice(0, 200);
      const next = event.type === 'turn.completed' ? normalizeTokenUsage(event.usage) : null;
      if (next) {
        const sum = Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value + (usage?.[key] ?? 0)]));
        if (Object.values(sum).every(Number.isSafeInteger)) usage = sum;
      }
      onEvent?.(event);
    } catch {}
  }
  return {
    push(chunk) {
      for (const part of String(chunk).split(/(?<=\n)/)) {
        if (!dropping) pending += part;
        if (pending.length > 500_000) { pending = ''; dropping = true; }
        if (part.endsWith('\n')) { if (!dropping) line(pending); pending = ''; dropping = false; }
      }
    },
    end() { if (pending && !dropping) line(pending); pending = ''; },
    get sessionId() { return sessionId; },
    get usage() { return usage; },
  };
}

/** Trusted wrapper reads only metrics for this CLI session, never auth or message content. */
export async function readCodexSessionUsage(codexHome, sessionId) {
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(sessionId ?? '')) return null;
  let inspected = 0;
  async function locate(directory, depth = 0) {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (++inspected > 10_000) return null;
      const path = join(directory, entry.name);
      if (entry.isFile() && entry.name.endsWith(`-${sessionId}.jsonl`)) return path;
      if (entry.isDirectory() && depth < 3) { const found = await locate(path, depth + 1); if (found) return found; }
    }
    return null;
  }
  try {
    const path = await locate(join(codexHome, 'sessions'));
    if (!path || (await stat(path)).size > 50_000_000) return null;
    let model, reasoningEffort, usage = null, maxContextTokens = 0;
    const stream = createReadStream(path, { encoding: 'utf8' });
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    try {
      for await (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (event.type === 'turn_context' && typeof event.payload?.model === 'string') model = event.payload.model.slice(0, 100);
          if (event.type === 'turn_context') {
            const effort = event.payload?.effort ?? event.payload?.reasoning_effort;
            if (['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'].includes(effort)) reasoningEffort = effort;
          }
          if (event.type === 'event_msg' && event.payload?.type === 'token_count') {
            usage = normalizeTokenUsage(event.payload.info?.total_token_usage) ?? usage;
            const count = event.payload.info?.last_token_usage?.input_tokens;
            if (Number.isSafeInteger(count) && count >= 0) maxContextTokens = Math.max(maxContextTokens, count);
          }
        } catch {}
      }
    } finally { lines.close(); stream.destroy(); }
    return { usage: usage ? { ...usage, ...(model ? { model } : {}), ...(reasoningEffort ? { reasoningEffort } : {}), maxContextTokens } : null, model, ...(reasoningEffort ? { reasoningEffort } : {}) };
  } catch { return null; }
}
