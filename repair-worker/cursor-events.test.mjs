import test from 'node:test';
import assert from 'node:assert/strict';
import { createCursorEventCollector } from './cursor-events.mjs';

const result = (text = '{}', usage = undefined) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, session_id: 's1', result: text, ...(usage === undefined ? {} : { usage }) }) + '\n';
const probeUsage = { inputTokens: 5_514, cacheReadTokens: 12_511, cacheWriteTokens: 0, outputTokens: 123 };
test('handles split UTF-8 events and reads only the terminal result', () => {
  const collector = createCursorEventCollector();
  const data = Buffer.from(JSON.stringify({ type: 'system', subtype: 'init', model: 'Composer 2.5', session_id: 's1' }) + '\n' + result('{"text":"あ"}'));
  for (const byte of data) collector.push(Buffer.from([byte]));
  collector.end();
  assert.equal(collector.report, '{"text":"あ"}');
  assert.equal(collector.model, 'Composer 2.5');
  assert.equal(collector.usage, null);
});

test('normalizes the unique terminal usage block with the confirmed model', () => {
  const collector = createCursorEventCollector();
  collector.push('{"type":"system","subtype":"init","model":"composer-2.5","session_id":"s1"}\n');
  collector.push(result('{"text":"ok"}', probeUsage));
  collector.end();
  assert.deepEqual(collector.usage, {
    inputTokens: 18_025, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 0,
    model: 'composer-2.5', accounting: { source: 'cursor_terminal', coverage: 'partial' },
  });
});

test('stays unknown when the knowledgeable terminal is missing, duplicated, or malformed', () => {
  for (const data of [result('{"text":"ok"}', probeUsage).slice(0, -30),
    result('{"text":"ok"}', probeUsage) + result('{"text":"ok"}', probeUsage),
    JSON.stringify({ type: 'assistant', message: { content: [{ text: 'x' }] } }) + '\n' + JSON.stringify(probeUsage) + '\n']) {
    const collector = createCursorEventCollector(); collector.push(data); collector.end();
    assert.equal(collector.usage, null);
  }
});

test('terminal usage failures never weaken report validation', () => {
  for (const usage of [null, 'tokens', [], { inputTokens: -1 }, { inputTokens: 5_514, cacheReadTokens: 12_511, outputTokens: 123 }]) {
    const collector = createCursorEventCollector();
    collector.push('{"type":"system","subtype":"init","model":"composer-2.5"}\n');
    collector.push(result('{"text":"ok"}', usage));
    collector.end();
    assert.equal(collector.report, '{"text":"ok"}');
    assert.equal(collector.usage, null);
  }
});
test('forwards tool names only, without prompts, tool arguments, output or final report', () => {
  const events = [], collector = createCursorEventCollector({ onEvent: (event) => events.push(event) });
  collector.push(JSON.stringify({ type: 'user', message: 'private prompt' }) + '\n');
  collector.push(JSON.stringify({ type: 'tool_call', subtype: 'started', tool_call: { shellToolCall: { args: { command: 'private command' } } } }) + '\n');
  collector.push(JSON.stringify({ type: 'assistant', message: { content: [{ text: 'private report' }] } }) + '\n');
  collector.push(result('private report')); collector.end();
  assert.deepEqual(events, [{ kind: 'tool', tool: 'shellToolCall', status: 'started' }]);
});
test('duplicate results, conflicting session IDs, malformed and oversized lines fail closed', () => {
  for (const data of [result() + result(), 'null\n' + result(), '{broken}\n' + result(), 'x'.repeat(500_001) + '\n' + result(),
    '{"type":"system","subtype":"init","session_id":"other"}\n' + result()]) {
    const collector = createCursorEventCollector(); collector.push(data); collector.end();
    assert.equal(collector.report, null);
  }
});
test('oversized echoed prompts do not discard the independent final report', () => {
  const collector = createCursorEventCollector();
  collector.push(JSON.stringify({ type: 'user', message: { text: 'x'.repeat(600_000) } }) + '\n' + result());
  collector.end();
  assert.equal(collector.report, '{}');
});
test('logging failures and unsupported usage fields cannot fabricate or lose a terminal result', () => {
  const collector = createCursorEventCollector({ onEvent: () => { throw new Error('log failed'); } });
  collector.push('{"type":"tool_call","subtype":"started","tool_call":{"readToolCall":{}}}\n');
  collector.push('{"type":"usage","usage":{"input_tokens":100}}\n' + result()); collector.end();
  assert.equal(collector.report, '{}');
  assert.equal(collector.usage, null);
});
test('uses the last complete assistant message only when confirmed by a successful terminal suffix', () => {
  const assistant = (text) => JSON.stringify({ type: 'assistant', session_id: 's1', message: { role: 'assistant', content: [{ type: 'text', text }] } }) + '\n';
  const collector = createCursorEventCollector();
  collector.push(assistant('Inspecting evidence.') + '{"type":"tool_call","subtype":"completed"}\n'
    + assistant('{"ok":true}\n') + result('Inspecting evidence.\n\n{"ok":true}\n\n'));
  collector.end();
  assert.equal(collector.report, '{"ok":true}');
  for (const tail of [result('The final answer is missing'), '{"type":"tool_call","subtype":"started"}\n' + result('Progress\n{"ok":true}'),
    JSON.stringify({ type: 'result', subtype: 'error', is_error: true, result: '{"ok":true}' })]) {
    const rejected = createCursorEventCollector();
    rejected.push(assistant('{"ok":true}') + tail); rejected.end();
    assert.notEqual(rejected.report, '{"ok":true}');
  }
});
