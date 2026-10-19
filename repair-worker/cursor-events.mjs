import { StringDecoder } from 'node:string_decoder';
import { normalizeCursorUsage } from './cursor-usage.mjs';

export const MAX_REPORT_BYTES = 100_000;
const MAX_EVENT_BYTES = 500_000;

/** Public stream only. Cursor does not document compatible token counters. */
export function createCursorEventCollector({ onEvent } = {}) {
  const decoder = new StringDecoder('utf8');
  let pending = '', dropping = false, sessionId = null, model = null;
  let terminal = null, terminals = 0, invalid = false, finalAssistant = null;
  let terminalUsage = undefined;
  function emit(event) { try { onEvent?.(event); } catch { /* Logging is optional. */ } }
  function line(value) {
    let event;
    try { event = JSON.parse(value); } catch { invalid = true; return; }
    if (!event || typeof event !== 'object' || Array.isArray(event)) { invalid = true; return; }
    if (['tool_call', 'retry', 'user'].includes(event.type)) finalAssistant = null;
    if (event.type === 'assistant') {
      const content = event.message?.content;
      finalAssistant = Array.isArray(content) && content.every((part) => part.type === 'text' && typeof part.text === 'string')
        ? content.map((part) => part.text).join('').trim() : null;
      if (finalAssistant && Buffer.byteLength(finalAssistant) > MAX_REPORT_BYTES) finalAssistant = null;
      if (event.session_id && sessionId && event.session_id !== sessionId) invalid = true;
    }
    if (event.type === 'system' && event.subtype === 'init') {
      if (typeof event.session_id === 'string') sessionId = event.session_id.slice(0, 200);
      if (typeof event.model === 'string') model = event.model.slice(0, 100);
    }
    if (event.type === 'result') {
      terminals++;
      if (typeof event.session_id === 'string') {
        if (sessionId && sessionId !== event.session_id) invalid = true;
        sessionId = event.session_id.slice(0, 200);
      }
      if (event.subtype !== 'success' || event.is_error !== false || typeof event.result !== 'string'
        || Buffer.byteLength(event.result) > MAX_REPORT_BYTES) invalid = true;
      else {
        terminal = event.result;
        // Usage arrives on the unique successful terminal result only. An
        // unusable usage block keeps the measurement unknown; it never weakens
        // or invalidates the report itself.
        terminalUsage = event.usage && typeof event.usage === 'object' && !Array.isArray(event.usage) ? event.usage : undefined;
      }
    } else if (terminals) invalid = true;
    if (event.type === 'error') { invalid = true; emit({ kind: 'error', text: 'Cursor reported an execution error' }); }
    if (event.type === 'tool_call') {
      const calls = event.tool_call;
      const tool = calls && typeof calls === 'object' ? Object.keys(calls)[0] : null;
      // Deliberately omit shell arguments, tool results and assistant/report text.
      if (tool && /^[a-zA-Z0-9_]{1,80}$/.test(tool)) emit({ kind: 'tool', tool, status: event.subtype === 'started' ? 'started' : 'completed' });
    }
  }
  function consume(value) {
    for (const part of value.split(/(?<=\n)/)) {
      if (!dropping) pending += part;
      if (Buffer.byteLength(pending) > MAX_EVENT_BYTES) {
        // The CLI echoes user prompts and tool output. Skip oversized diagnostics
        // without retaining their contents; oversized/unknown terminal data fails.
        if (terminals || !/^\s*\{\s*"type"\s*:\s*"(?:user|assistant|tool_call)"/.test(pending.slice(0, 200))) invalid = true;
        finalAssistant = null;
        pending = ''; dropping = true;
      }
      if (part.endsWith('\n')) {
        if (!dropping && pending.trim()) line(pending);
        // Oversized diagnostic events may be skipped; a skipped result still
        // cannot succeed because a unique successful terminal is mandatory.
        pending = ''; dropping = false;
      }
    }
  }
  return {
    push(chunk) { consume(typeof chunk === 'string' ? chunk : decoder.write(chunk)); },
    end() { consume(decoder.end()); if (pending.trim() && !dropping) line(pending); pending = ''; },
    get sessionId() { return sessionId; },
    get model() { return model; },
    get report() {
      if (invalid || terminals !== 1) return null;
      // The pinned CLI aggregates progress text into result. Its final complete
      // assistant message must also be the terminal suffix before we use it.
      // Never extract arbitrary JSON from commentary or an earlier tool turn.
      return finalAssistant && terminal.trimEnd().endsWith(finalAssistant) ? finalAssistant : terminal;
    },
    get usage() {
      // Normalized from the unique accepted terminal only: duplicates,
      // conflicting or malformed streams keep the measurement unknown.
      if (invalid || terminals !== 1) return null;
      // Computed lazily so the confirmed model can also arrive through the
      // session init event.
      return normalizeCursorUsage(terminalUsage, { confirmedModel: model });
    },
  };
}
