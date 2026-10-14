import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCodexEventCollector, normalizeTokenUsage, readCodexSessionUsage } from './codex-usage.mjs';

const event = (input, cached, output) => JSON.stringify({ type: 'turn.completed', usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output } });
test('collects split JSON events after oversized tool output and sums turns without double-counting cached input', () => {
  const collector = createCodexEventCollector();
  collector.push('{"type":"thread.started","thread_');
  collector.push('id":"session"}\n');
  collector.push('x'.repeat(500_001));
  collector.push('\n' + event(1000, 800, 100) + '\n' + event(2000, 1500, 200));
  collector.end();
  assert.equal(collector.sessionId, 'session');
  assert.deepEqual(collector.usage, { inputTokens: 3000, cachedInputTokens: 2300, outputTokens: 300 });
});
test('distinguishes missing usage from a measured zero and rejects invalid counters', () => {
  assert.equal(createCodexEventCollector().usage, null);
  assert.deepEqual(normalizeTokenUsage({ input_tokens: 0, cached_input_tokens: 0, output_tokens: 0 }), { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 });
  for (const input of [-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1, '1']) assert.equal(normalizeTokenUsage({ input_tokens: input, cached_input_tokens: 0, output_tokens: 1 }), null);
  assert.equal(normalizeTokenUsage({ input_tokens: 1, cached_input_tokens: 2, output_tokens: 1 }), null);
});
test('reads model and cumulative session usage once, including maximum context rather than total session input', async () => {
  const home = await mkdtemp(join(tmpdir(), 'codex-usage-'));
  const id = '01a138a8-a984-7172-9e22-43e251314f86';
  try {
    const directory = join(home, 'sessions', '2026', '10', '14');
    await mkdir(directory, { recursive: true });
    const usage = { input_tokens: 300_000, cached_input_tokens: 250_000, output_tokens: 2000 };
    await writeFile(join(directory, `rollout-${id}.jsonl`), [
      { type: 'turn_context', payload: { model: 'gpt-6-luna', effort: 'max' } },
      ...[1, 2].map(() => ({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: usage, last_token_usage: { input_tokens: 50_000 } } } })),
    ].map(JSON.stringify).join('\n'));
    assert.deepEqual(await readCodexSessionUsage(home, id), { model: 'gpt-6-luna', reasoningEffort: 'max', usage: { inputTokens: 300_000, cachedInputTokens: 250_000, outputTokens: 2000, model: 'gpt-6-luna', reasoningEffort: 'max', maxContextTokens: 50_000 } });
    assert.equal(await readCodexSessionUsage(home, '../../auth.json'), null);
  } finally { await rm(home, { recursive: true, force: true }); }
});
