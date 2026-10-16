/** Only public CLI progress events are logged; session transcripts are never read. */
export function createRepairActivityLog({ jobId, enabled = false, redact = String, write = console.log, now = Date.now, maxEvents = 300, maxBytes = 128_000, maxLine = 1600 }) {
  const started = now();
  let events = 0, bytes = 0, limited = false;
  function clean(value) {
    return redact(String(value ?? ''))
      .replace(/\bBearer\s+[^\s"'`]+/gi, 'Bearer [REDACTED]')
      .replace(/\bauthorization\s*[:=][^\r\n]*/gi, 'authorization=[REDACTED]')
      .replace(/\b(?:cookie|set-cookie)\s*[:=][^\r\n]*/gi, 'cookie=[REDACTED]')
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED]')
      .replace(/((?:\b[A-Z_][A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|KEY)|\btoken|\bcredential)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"']+)/gi, '$1[REDACTED]')
      .replace(/https?:\/\/[^\s"'`<>]+/gi, (value) => {
        try { const url = new URL(value); return `${url.origin}${url.pathname}${url.search ? '?[REDACTED]' : ''}`; }
        catch { return '[URL REDACTED]'; }
      })
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ');
  }
  function output(stage, value, debug = false) {
    if (debug && (!enabled || limited)) return;
    const prefix = `[repair ${jobId}][${stage}][+${((now() - started) / 1000).toFixed(1)}s] `;
    const safe = clean(value);
    const line = prefix + safe.slice(0, maxLine) + (safe.length > maxLine ? ' …[truncated]' : '');
    if (debug) {
      const size = Buffer.byteLength(line);
      if (events >= maxEvents || bytes + size > maxBytes) {
        limited = true;
        output('debug', 'Activity log limit reached; further debug events suppressed. Lifecycle logs continue.');
        return;
      }
      events++; bytes += size;
    }
    try { write(line); } catch { /* Logging must not affect the repair or lease. */ }
  }
  return {
    message: (text) => output('worker', text),
    codex(stage, batch) {
      const label = batch == null ? stage : `${stage} group ${batch}`;
      return {
        started: () => output(label, 'Codex started'),
        completed: ({ exitCode, usage } = {}) => output(label, `Codex finished; exit=${exitCode ?? 'interrupted'}${usage ? `; tokens input=${usage.inputTokens}, cached=${usage.cachedInputTokens}, output=${usage.outputTokens}` : '; usage unavailable'}`),
        event: enabled ? (event) => {
          const item = event.item;
          if (event.type === 'item.started' && item?.type === 'command_execution') output(label, `Command started: ${item.command ?? '(unnamed)'}`, true);
          if (event.type === 'item.completed') {
            if (item?.type === 'reasoning') output(label, `Summary: ${item.text ?? ''}`, true);
            else if (item?.type === 'agent_message') output(label, /^[\s]*[\[{]/.test(item.text ?? '') ? 'Structured report emitted' : `Progress: ${item.text ?? ''}`, true);
            else if (item?.type === 'command_execution') output(label, `Command finished; exit=${item.exit_code ?? 'unknown'}: ${item.command ?? '(unnamed)'}`, true);
            else if (item?.type === 'file_change') output(label, `File changes: ${(item.changes ?? []).slice(0, 20).map((change) => `${change.kind}: ${change.path}`).join(', ')}`, true);
            else if (item?.type === 'mcp_tool_call') output(label, `Tool finished: ${item.server ?? ''}/${item.tool ?? ''}; status=${item.status ?? 'unknown'}`, true);
            else if (item?.type === 'todo_list') output(label, `Plan progress: ${(item.items ?? []).filter((task) => task.completed).length}/${item.items?.length ?? 0}`, true);
          }
          if (['error', 'turn.failed'].includes(event.type)) output(label, `Codex error: ${event.error?.message ?? event.message ?? 'unspecified'}`, true);
        } : undefined,
      };
    },
  };
}
