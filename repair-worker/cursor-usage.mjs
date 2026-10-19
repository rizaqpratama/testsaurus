/**
 * Normalizes the pinned Cursor terminal result's public usage block into the
 * Testsaurus token contract.
 *
 * The pinned CLI's `inputTokens` field is FRESH input: its implementation
 * converts upstream total input by subtracting cache-read and cache-write
 * tokens, then sums usage for subsequent background continuation turns before
 * emitting the result. Testsaurus stores inclusive input, so a valid
 * measurement is:
 *
 *   inputTokens        = freshInput + cacheRead + cacheWrite
 *   cachedInputTokens  = cacheRead
 *   outputTokens       = reported output
 *   cacheWriteTokens   = cacheWrite (retained separately; no Composer rate yet)
 *
 * Missing, invalid, duplicate, conflicting, or truncated counters keep the
 * measurement unknown: unknown counters never become fabricated zero usage.
 */
const REQUIRED_FIELDS = ['inputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens'];

export function normalizeCursorUsage(raw, { confirmedModel } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const counts = Object.fromEntries(REQUIRED_FIELDS.map((field) => [field, raw[field]]));
  for (const value of Object.values(counts)) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
  }
  const inputTokens = counts.inputTokens + counts.cacheReadTokens + counts.cacheWriteTokens;
  if (!Number.isSafeInteger(inputTokens)) return null;
  return {
    inputTokens,
    cachedInputTokens: counts.cacheReadTokens,
    outputTokens: counts.outputTokens,
    cacheWriteTokens: counts.cacheWriteTokens,
    ...(typeof confirmedModel === 'string' && confirmedModel ? { model: confirmedModel.slice(0, 100) } : {}),
    // Terminal accounting is a measurement subset: the public contract does not
    // establish coverage of every retry/subagent, so it is never claimed complete.
    accounting: { source: 'cursor_terminal', coverage: 'partial' },
  };
}
