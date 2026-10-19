import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepairActivityLog } from './activity-log.mjs';
import { createCursorEventCollector } from './cursor-events.mjs';
import { redactRepairText } from '../shared/src/automation-repair-policy.ts';

const completed = (_, fields) => ({ kind: 'progress', text: fields.text ?? '' });
function fixture(options = {}) {
  const lines = [];
  const log = createRepairActivityLog({ jobId: 13, enabled: true, redact: (text) => redactRepairText(text, 500_000, ['worker-secret', 'reader-secret']), write: (line) => lines.push(line), ...options });
  return { lines, log, activity: log.agent('repair', 2) };
}

test('debug off retains lifecycle messages without any model activity', () => {
  const { log, activity, lines } = fixture({ enabled: false });
  assert.equal(activity.event, undefined);
  activity.started(); activity.completed({ exitCode: 0 }); log.message('Investigation finished');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /\[repair 13\]\[repair group 2\].*Cursor started/);
  assert.match(lines[2], /Investigation finished/);
});

test('logs normalized tool metadata without raw command arguments or results', () => {
  const { activity, lines } = fixture();
  activity.event({ kind: 'tool', tool: 'shellToolCall', status: 'started', args: 'private arguments' });
  activity.event({ kind: 'tool', tool: 'writeToolCall', status: 'completed', result: 'private output' });
  activity.event({ type: 'assistant', message: 'private final report' });
  assert.match(lines.join('\n'), /Tool started: shellToolCall/);
  assert.match(lines.join('\n'), /Tool completed: writeToolCall/);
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
  log.agent('triage', 3).event(completed('reasoning', { text: 'two' }));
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

test('split public events stay bounded when logging fails; usage remains unavailable', () => {
  const { activity, lines } = fixture();
  const collector = createCursorEventCollector({ onEvent: activity.event });
  const event = JSON.stringify({ type: 'tool_call', subtype: 'started', tool_call: { shellToolCall: { args: { command: 'worker-secret' } } } }) + '\n';
  collector.push(event.slice(0, 65)); collector.push(event.slice(65)); collector.end();
  assert.doesNotMatch(lines.join('\n'), /worker-secret/);
  assert.match(lines.join('\n'), /shellToolCall/);
  assert.equal(collector.usage, null);
  const { activity: sink } = fixture({ write: () => { throw Error('sink unavailable'); } });
  assert.doesNotThrow(() => { sink.started(); sink.event({ kind: 'progress', text: 'summary' }); sink.completed(); });
});

test('redacts a Cursor key even in unlabelled diagnostic output', () => {
  assert.equal(redactRepairText('value crsr_synthetic_abcdefghijklmnop end'), 'value [REDACTED] end');
});
