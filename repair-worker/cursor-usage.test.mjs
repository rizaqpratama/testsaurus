import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCursorUsage } from './cursor-usage.mjs';

// Live read-only API-key probe recorded 2026-10-19: fresh input 5,514; cache
// read 12,511; cache write 0; output 123 (inclusive input 18,025).
const probe = { inputTokens: 5_514, cacheReadTokens: 12_511, cacheWriteTokens: 0, outputTokens: 123 };

test('maps fresh-input terminal counters onto the inclusive-input contract', () => {
  assert.deepEqual(normalizeCursorUsage(probe, { confirmedModel: 'composer-2.5' }), {
    inputTokens: 18_025,
    cachedInputTokens: 12_511,
    outputTokens: 123,
    cacheWriteTokens: 0,
    model: 'composer-2.5',
    accounting: { source: 'cursor_terminal', coverage: 'partial' },
  });
});

test('accepts reported nonzero cache writes and reduces confirmed model length', () => {
  const usage = normalizeCursorUsage(
    { ...probe, cacheWriteTokens: 40 },
    { confirmedModel: `m-${'x'.repeat(120)}` },
  );
  assert.deepEqual(usage, {
    inputTokens: 18_065,
    cachedInputTokens: 12_511,
    outputTokens: 123,
    cacheWriteTokens: 40,
    model: `m-${'x'.repeat(98)}`,
    accounting: { source: 'cursor_terminal', coverage: 'partial' },
  });
});

test('missing, non-numeric, fractional, negative or unsafe counters stay unknown', () => {
  for (const [field, value] of Object.entries({
    inputTokens: [undefined, '5514', 5_514.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1],
    cacheReadTokens: [undefined, null, 0.5, -2_000],
    cacheWriteTokens: [undefined, '0', 1.5, -0.5],
    outputTokens: [undefined, false, 123.9, -123],
  })) {
    for (const bad of value) {
      assert.equal(normalizeCursorUsage({ ...probe, [field]: bad }), null, `${field}=${String(bad)}`);
    }
  }
});

test('an overflowing inclusive sum cannot become a measurement', () => {
  assert.equal(normalizeCursorUsage({ inputTokens: Number.MAX_SAFE_INTEGER, cacheReadTokens: 12_511, cacheWriteTokens: 1, outputTokens: 1 }), null);
});

test('missing or structured-invalid usage objects are unknown without fabrication', () => {
  for (const raw of [undefined, null, 'usage', [], { inputTokens: 1 }]) {
    assert.equal(normalizeCursorUsage(raw), null);
  }
  assert.deepEqual(normalizeCursorUsage({ ...probe, totalCostUsd: 'ignored' }, {}), {
    inputTokens: 18_025,
    cachedInputTokens: 12_511,
    outputTokens: 123,
    cacheWriteTokens: 0,
    accounting: { source: 'cursor_terminal', coverage: 'partial' },
  });
});
