/** Only public CLI progress events are logged; session transcripts are never read. */
export function createRepairActivityLog({ jobId, enabled = false, agentName = 'Cursor', redact = String, write = console.log, now = Date.now, maxEvents = 300, maxBytes = 128_000, maxLine = 1600 }) {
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
    agent(stage, batch) {
      const label = batch == null ? stage : `${stage} group ${batch}`;
      return {
        started: () => output(label, `${agentName} started`),
        completed: ({ exitCode, usage } = {}) => output(label, `${agentName} finished; exit=${exitCode ?? 'interrupted'}${usage ? `; tokens input=${usage.inputTokens}, cached=${usage.cachedInputTokens}, output=${usage.outputTokens}` : '; usage unavailable'}`),
        event: enabled ? (event) => {
          if (event.kind === 'tool') output(label, `Tool ${event.status}: ${event.tool}`, true);
          if (event.kind === 'progress') output(label, `Progress: ${event.text ?? ''}`, true);
          if (event.kind === 'error') output(label, `${agentName} error: ${event.text ?? 'unspecified'}`, true);
          if (event.kind === 'report_display_normalized') output(label, 'Shortened display text; full wording retained in detailed reasoning.', true);
        } : undefined,
      };
    },
  };
}
