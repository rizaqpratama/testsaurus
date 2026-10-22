import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeFinalTurnFetch, finalReportMessages, FINAL_REPORT_INSTRUCTION } from './opencode-final-turn.mjs';
import RepairBudgetPlugin from './opencode-budget-plugin.mjs';
import { wrapRepairModel } from './opencode-provider.mjs';
import { OPENCODE_FREE_MODEL } from './deepseek.mjs';

const summary = 'CRITICAL - MAXIMUM STEPS REACHED\n\nSynthetic pinned-harness reminder. Respond with text ONLY.';
const prior = [{ role: 'user', content: 'Original schema and five cases' },
  { role: 'assistant', content: 'Observed source evidence' }, { role: 'tool', content: 'Contradictory evidence' }];

test('only the trailing native summary is replaced; original evidence and schema survive', () => {
  const messages = [...prior, { role: 'assistant', content: summary }];
  assert.deepEqual(finalReportMessages(messages), [...prior, { role: 'user', content: FINAL_REPORT_INSTRUCTION }]);
  assert.equal(messages.at(-1).content, summary);
  for (const role of ['user', 'tool']) {
    const evidence = [...prior, { role, content: summary }];
    assert.deepEqual(finalReportMessages(evidence).slice(0, -1), evidence);
  }
  assert.equal(finalReportMessages([...prior, { role: 'assistant', content: 'An ordinary observation' }]).length, 5);
});

test('native fetch reserves exactly one tool-free report request without changing route, auth or abort signal', async () => {
  const calls = []; let finalized = 0;
  const bounded = createNativeFinalTurnFetch({ maxToolTurns: 3, onFinalize: () => finalized++,
    fetcher: async (...args) => { calls.push(args); return 'response'; } });
  const url = 'https://opencode.ai/inference/openai/v1/chat/completions';
  const signal = new AbortController().signal;
  const init = { method: 'POST', signal, headers: { authorization: 'Bearer synthetic-public' },
    body: JSON.stringify({ model: OPENCODE_FREE_MODEL, messages: prior, tools: [{ name: 'read' }], parallel_tool_calls: true, stream: true }) };
  for (let i = 0; i < 3; i++) await bounded(url, init);
  assert.equal(calls[0][1], init);
  await bounded(url, { ...init, body: JSON.stringify({ ...JSON.parse(init.body), messages: [...prior, { role: 'assistant', content: summary }] }) });
  const [actualUrl, final] = calls.at(-1), body = JSON.parse(final.body);
  assert.equal(actualUrl, url); assert.equal(final.headers, init.headers); assert.equal(final.signal, signal);
  assert.deepEqual(body.tools, []); assert.equal(body.tool_choice, 'none'); assert.equal(body.parallel_tool_calls, undefined);
  assert.equal(body.model, OPENCODE_FREE_MODEL); assert.equal(body.stream, true);
  assert.deepEqual(body.messages, [...prior, { role: 'user', content: FINAL_REPORT_INSTRUCTION }]);
  assert.equal(finalized, 1);
  await assert.rejects(bounded(url, init), /already consumed/); assert.equal(calls.length, 4);
  await bounded('https://opencode.ai/models', { method: 'GET' }); assert.equal(calls.length, 5);
});

test('custom providers remove the same native summary on the last request and cannot run another request', async () => {
  const calls = [];
  const model = wrapRepairModel({ doStream: async input => {
    calls.push(input); return { stream: ReadableStream.from([]) };
  } }, { provider: 'deepseek', model: 'fixture', maxToolTurns: 1, write: () => {} });
  await (await model.doStream({ prompt: prior })).stream.cancel();
  await (await model.doStream({ prompt: [...prior, { role: 'assistant', content: [{ type: 'text', text: summary }] }] })).stream.cancel();
  assert.deepEqual(calls[1].prompt.slice(0, -1), prior);
  assert.deepEqual(calls[1].tools, []); assert.deepEqual(calls[1].toolChoice, { type: 'none' });
  assert.equal(calls[1].prompt.at(-1).content[0].text, FINAL_REPORT_INSTRUCTION);
  await assert.rejects(model.doStream({ prompt: prior }), /Agent provider request ended/);
  assert.equal(calls.length, 2);
});

test('managed native budget uses configured steps and rejects tools after finalization', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (_url, init) => { calls.push(JSON.parse(init.body)); return new Response('ok'); };
    const plugin = await RepairBudgetPlugin();
    await plugin.config({ agent: { repair: { steps: 4 } } });
    const { fetch } = await plugin.auth.loader();
    const init = { body: JSON.stringify({ model: OPENCODE_FREE_MODEL, messages: prior }) };
    for (let i = 0; i < 3; i++) await fetch('https://opencode.ai/synthetic', init);
    await plugin['tool.execute.before']({ sessionID: 'native' });
    await fetch('https://opencode.ai/synthetic', init);
    assert.equal(calls.at(-1).tool_choice, 'none');
    await assert.rejects(plugin['tool.execute.before']({ sessionID: 'native' }), /Final report/);
  } finally { globalThis.fetch = originalFetch; }
});
