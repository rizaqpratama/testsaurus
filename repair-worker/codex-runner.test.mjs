import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createProcessRunner } from './process-runner.mjs';
import { codexReportPath, executeCodex } from './codex-runner.mjs';
import { createRepairActivityLog } from './activity-log.mjs';

async function fixture(callback) {
  const cwd = await mkdtemp(join(tmpdir(), 'repair-codex-test-'));
  try { await callback(cwd); } finally { await rm(cwd, { recursive: true, force: true }); }
}

test('triage uses read-only sandbox and stdin, with attached images and structured output', async () => fixture(async (cwd) => {
  const reportPath = join(cwd, 'report.json');
  await writeFile(reportPath, JSON.stringify({ action: 'retry', reasoning: 'Transient connection failure' }));
  let call;
  const result = await executeCodex({ run: async (...args) => { call = args; return { exitCode: 0, stdout: '{"type":"thread.started","thread_id":"triage-session"}\n', stderr: '' }; },
    runnerArgs: ['codex', 'env', '-i', 'codex'], cwd, prompt: 'Failure evidence', reportPath, schemaPath: join(cwd, 'schema.json'),
    sandbox: 'read-only', timeoutMs: 100, images: [join(cwd, 'screenshot.png')], parseReport: (value) => { if (!value.reasoning) throw new Error(); return value; } });
  assert.equal(call[1][call[1].indexOf('--sandbox') + 1], 'read-only');
  assert.equal(call[1][call[1].indexOf('--model') + 1], 'gpt-6-luna');
  assert.equal(call[1][call[1].indexOf('-c') + 1], 'model_reasoning_effort="max"');
  assert.equal(call[1][call[1].indexOf('--image') + 1], join(cwd, 'screenshot.png'));
  assert.equal(call[2].input, 'Failure evidence');
  assert.equal(call[1].includes('Failure evidence'), false);
  assert.equal(result.structured.action, 'retry');
  assert.equal(result.sessionId, 'triage-session');
}));

test('a successful process with invalid triage output cannot authorize editing', async () => fixture(async (cwd) => {
  const reportPath = join(cwd, 'report.json');
  await writeFile(reportPath, '{"unexpected":true}');
  await assert.rejects(executeCodex({ run: async () => ({ exitCode: 0, stdout: '', stderr: '' }), runnerArgs: [], cwd,
    reportPath, schemaPath: join(cwd, 'schema.json'), sandbox: 'read-only', prompt: '', parseReport: () => { throw new Error('Invalid classification'); } }), /invalid structured report/);
}));

test('missing output from a failed process remains a failure without a fabricated classification', async () => fixture(async (cwd) => {
  const result = await executeCodex({ run: async () => ({ exitCode: 1, stdout: '', stderr: 'Login expired' }), runnerArgs: [], cwd,
    reportPath: join(cwd, 'missing.json'), schemaPath: join(cwd, 'schema.json'), sandbox: 'read-only', prompt: '', parseReport: (value) => value });
  assert.equal(result.exitCode, 1);
  assert.equal(result.structured, null);
}));


test('the repair report uses the prepared output directory and is readable after the CLI exits', async () => fixture(async (cwd) => {
  await mkdir(join(cwd, '.repair-output'));
  const reportPath = codexReportPath(cwd);
  const runner = createProcessRunner();
  const result = await executeCodex({ run: async (_, args, opts) => {
    assert.equal(args[args.indexOf('--model') + 1], 'gpt-6-luna');
    assert.equal(args[args.indexOf('-c') + 1], 'model_reasoning_effort="max"');
    return runner.run(process.execPath,
    ['-e', 'require("fs").writeFileSync(process.argv[1], JSON.stringify({ diagnosis: "Fixed selector" }))', args[args.indexOf('--output-last-message') + 1]], opts); },
    runnerArgs: [], cwd, prompt: '', reportPath, schemaPath: join(cwd, 'schema.json'), sandbox: 'workspace-write', timeoutMs: 1000,
    parseReport: (value) => { if (!value.diagnosis) throw new Error('Invalid'); return value; } });
  assert.equal(result.structured.diagnosis, 'Fixed selector');
  assert.equal(reportPath, join(cwd, '.repair-output', 'repair.json'));
}));

test('usage survives truncated logs and invalid reports, without counting the captured stdout twice', async () => fixture(async (cwd) => {
  const reportPath = join(cwd, 'report.json');
  await writeFile(reportPath, '{}');
  let usage;
  await assert.rejects(executeCodex({ run: async (_, __, options) => {
    const events = '{"type":"turn.completed","usage":{"input_tokens":1000,"cached_input_tokens":900,"output_tokens":100}}\n';
    options.onStdout(Buffer.from('x'.repeat(600_000) + '\n' + events));
    return { exitCode: 0, stdout: events, stderr: '', truncated: true };
  }, runnerArgs: [], cwd, prompt: '', reportPath, schemaPath: 'schema', sandbox: 'read-only', parseReport: () => { throw new Error('invalid'); }, onUsage: (value) => { usage = value; } }), /invalid structured report/);
  assert.deepEqual(usage, { inputTokens: 1000, cachedInputTokens: 900, outputTokens: 100 });
}));

test('an interrupted process can recover measured usage from its own session before reporting failure', async () => fixture(async (cwd) => {
  let usage;
  const expected = { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' };
  await assert.rejects(executeCodex({ run: async (_, __, options) => {
    options.onStdout('{"type":"thread.started","thread_id":"own-session"}\n');
    throw new Error('gosu timed out');
  }, runnerArgs: [], cwd, prompt: '', reportPath: join(cwd, 'report.json'), schemaPath: 'schema', sandbox: 'read-only', parseReport: (value) => value,
    resolveSessionUsage: async (sessionId) => { assert.equal(sessionId, 'own-session'); return { model: 'gpt-5.5', usage: expected }; },
    onUsage: (value) => { usage = value; },
  }), /timed out/);
  assert.deepEqual(usage, expected);
}));

test('forwards debug activity while Codex is running, without replaying captured stdout', async () => fixture(async (cwd) => {
  const lines = [];
  const activity = createRepairActivityLog({ jobId: 13, enabled: true, write: (line) => lines.push(line) }).codex('triage', 1);
  const reportPath = join(cwd, 'report.json');
  await writeFile(reportPath, '{}');
  await executeCodex({ run: async (_, __, options) => {
    const event = '{"type":"item.completed","item":{"id":"item_1","type":"reasoning","text":"Reading the source"}}\n';
    options.onStdout(event.slice(0, 30)); options.onStdout(event.slice(30));
    assert.equal(lines.length, 1, 'progress is visible before the process returns');
    return { exitCode: 0, stdout: event, stderr: '' };
  }, runnerArgs: [], cwd, prompt: 'private input prompt', reportPath, schemaPath: 'schema', sandbox: 'read-only', parseReport: (value) => value, onEvent: activity.event });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Reading the source/);
  assert.doesNotMatch(lines[0], /private input prompt/);
}));
