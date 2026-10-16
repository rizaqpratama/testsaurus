import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepairActivityLog } from './activity-log.mjs';
import { createCodexEventCollector } from './codex-usage.mjs';
import { redactRepairText } from '../shared/src/automation-repair-policy.ts';

const completed = (type, fields) => ({ type: 'item.completed', item: { type, ...fields } });
function fixture(options = {}) {
  const lines = [];
  const log = createRepairActivityLog({ jobId: 13, enabled: true, redact: (text) => redactRepairText(text, 500_000, ['worker-secret', 'reader-secret']), write: (line) => lines.push(line), ...options });
  return { lines, log, activity: log.codex('repair', 2) };
}

test('debug off retains lifecycle messages without any model activity', () => {
  const { log, activity, lines } = fixture({ enabled: false });
  assert.equal(activity.event, undefined);
  activity.started(); activity.completed({ exitCode: 0 }); log.message('Investigation finished');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /\[repair 13\]\[repair group 2\].*Codex started/);
  assert.match(lines[2], /Investigation finished/);
});

test('logs emitted summaries and tool metadata, never raw command output or tool arguments', () => {
  const { activity, lines } = fixture();
  activity.event(completed('reasoning', { text: 'Checking the login helper' }));
  activity.event({ type: 'item.started', item: { type: 'command_execution', command: 'rg "login" tests', aggregated_output: 'private response body' } });
  activity.event(completed('command_execution', { command: 'rg "login" tests', exit_code: 0, aggregated_output: 'private response body' }));
  activity.event(completed('file_change', { changes: [{ kind: 'update', path: 'tests/login.py', diff: 'private diff' }] }));
  activity.event(completed('mcp_tool_call', { server: 'files', tool: 'read', arguments: { password: 'private tool input' }, result: 'private tool output' }));
  activity.event(completed('agent_message', { text: '{"diagnosis":"private structured final report"}' }));
  activity.event({ type: 'response_item', payload: { type: 'reasoning', encrypted_content: 'private encrypted payload' } });
  assert.match(lines.join('\n'), /Summary: Checking the login helper/);
  assert.match(lines.join('\n'), /Command finished; exit=0/);
  assert.match(lines.join('\n'), /update: tests\/login.py/);
  assert.match(lines.join('\n'), /Tool finished: files\/read/);
  assert.match(lines.join('\n'), /Structured report emitted/);
  assert.doesNotMatch(lines.join('\n'), /private/);
});

test('redacts credentials before truncation, strips signed URLs and terminal control characters', () => {
  const { activity, lines } = fixture();
  for (const text of [
    'worker-secret reader-secret password="secret-value" ghp_abcdefghijklmnopqrstuvwxyz123456',
    'https://user:pass@example.com/path?sig=signed-secret#fragment',
    'CUSTOM_TOKEN=unquoted-secret',
    'Authorization: Basic basic-secret',
    'Cookie: session=cookie-secret',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
    'Checking\n\u001b[2Jforged log',
  ]) activity.event(completed('agent_message', { text }));
  const text = lines.join('\n');
  for (const secret of ['worker-secret', 'reader-secret', 'secret-value', 'ghp_abc', 'user:pass', 'signed-secret', 'fragment', 'unquoted-secret', 'basic-secret', 'cookie-secret', 'eyJhbGci']) assert.equal(text.includes(secret), false, secret);
  assert.equal(lines.some((line) => /[\r\n\u001b]/.test(line)), false);
});

test('caps activity per job across stages and keeps completion visible afterwards', () => {
  const { log, activity, lines } = fixture({ maxEvents: 2 });
  activity.event(completed('reasoning', { text: 'one' }));
  log.codex('triage', 3).event(completed('reasoning', { text: 'two' }));
  for (let n = 0; n < 5; n++) activity.event(completed('reasoning', { text: 'suppressed' }));
  log.message('Investigation finished');
  assert.equal(lines.length, 4);
  assert.equal(lines.filter((line) => line.includes('limit reached')).length, 1);
  assert.doesNotMatch(lines.join('\n'), /suppressed$/);
  assert.match(lines.at(-1), /Investigation finished/);
});

test('bounds individual lines and the total debug byte budget', () => {
  const { activity, lines } = fixture({ maxBytes: 600, maxLine: 100 });
  for (let n = 0; n < 20; n++) activity.event(completed('reasoning', { text: 'あ'.repeat(1000) }));
  const debug = lines.filter((line) => !line.includes('limit reached'));
  assert.ok(debug.every((line) => line.length < 190));
  assert.ok(debug.reduce((sum, line) => sum + Buffer.byteLength(line), 0) <= 600);
});

test('split JSONL events redact complete values and preserve measured usage even when logging fails', () => {
  const { activity, lines } = fixture();
  const collector = createCodexEventCollector({ onEvent: activity.event });
  const event = JSON.stringify(completed('reasoning', { text: 'worker-secret' })) + '\n';
  collector.push(event.slice(0, 65)); collector.push(event.slice(65)); collector.end();
  assert.doesNotMatch(lines.join('\n'), /worker-secret/);
  assert.match(lines.join('\n'), /REDACTED/);
  const broken = createCodexEventCollector({ onEvent: () => { throw Error('sink unavailable'); } });
  broken.push('{"type":"turn.completed","usage":{"input_tokens":10,"cached_input_tokens":5,"output_tokens":2}}\n'); broken.end();
  assert.deepEqual(broken.usage, { inputTokens: 10, cachedInputTokens: 5, outputTokens: 2 });
  const { activity: sink } = fixture({ write: () => { throw Error('sink unavailable'); } });
  assert.doesNotThrow(() => { sink.started(); sink.event(completed('reasoning', { text: 'summary' })); sink.completed(); });
});
