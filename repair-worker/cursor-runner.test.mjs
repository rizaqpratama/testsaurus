import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeCursor } from './cursor-runner.mjs';
import { REPAIR_REPORT_SCHEMA, parseRepairReport } from './repair-report.mjs';
import { REPAIR_TRIAGE_SCHEMA, parseRepairTriage } from '../shared/src/automation-repair-triage.ts';
import { caseTriageSchema, parseCaseTriages } from './build-runner.mjs';

const triage = { headline: 'Selector changed', summary: 'The selector references a removed ID', sourceReferences: [],
  baselineState: 'defect_present', cause: 'automation_defect', repeatability: 'consistent_failure', action: 'repair',
  confidence: 'high', reasoning: 'Evidence and source agree', evidence: ['tests/login.py:12'], limitations: [] };
const repair = { classification: 'automation_defect', changeSummary: 'Updated the selector', diagnosis: 'Selector changed',
  evidence: ['tests/login.py:12'], attemptedCommands: [], limitations: [] };
const terminal = (value, usage = undefined) => JSON.stringify({ type: 'system', subtype: 'init', model: 'composer-2.5' }) + '\n' + JSON.stringify({ type: 'result', subtype: 'success', is_error: false, session_id: 'session-1', result: JSON.stringify(value), ...(usage === undefined ? {} : { usage }) }) + '\n';
const probeUsage = { inputTokens: 5_514, cacheReadTokens: 12_511, cacheWriteTokens: 0, outputTokens: 123 };
const measuredUsage = {
  inputTokens: 18_025, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 0, model: 'composer-2.5',
  accounting: { source: 'cursor_terminal', coverage: 'partial' },
};
async function fixture(callback) {
  const cwd = await mkdtemp(join(tmpdir(), 'cursor-runner-'));
  try {
    await mkdir(join(cwd, '.repair-output'));
    const schemaPath = join(cwd, 'schema.json');
    await writeFile(schemaPath, JSON.stringify(REPAIR_TRIAGE_SCHEMA));
    await callback({ cwd, schemaPath, prompt: 'Private failure evidence',
      runnerArgs: ['repair-agent', 'env', '-i', 'bwrap'], triage: true, parseReport: parseRepairTriage });
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

test('triage uses Composer 2.5, enabled sandbox and stdin, with schemas and image paths', () => fixture(async (options) => {
  let call;
  const result = await executeCursor({ ...options, env: { CURSOR_API_KEY: 'test-cursor-secret' }, images: [join(options.cwd, 'evidence.png')], run: async (...args) => {
    call = args; return { exitCode: 0, stdout: terminal(triage), stderr: '' };
  } });
  assert.equal(call[0], '/usr/sbin/gosu');
  assert.equal(call[2].env.CURSOR_API_KEY, 'test-cursor-secret');
  assert.equal(JSON.stringify(call[1]).includes('test-cursor-secret'), false);
  assert.equal(call[2].input.includes('test-cursor-secret'), false);
  const args = call[1];
  assert.equal(args[args.indexOf('--model') + 1], 'composer-2.5');
  assert.equal(args[args.indexOf('--sandbox') + 1], 'enabled');
  assert.equal(args[args.indexOf('--mode') + 1], 'ask');
  assert.equal(args.includes('--force'), false);
  assert.equal(args.includes(options.prompt), false);
  assert.match(call[2].input, /Private failure evidence/);
  assert.match(call[2].input, /evidence\.png/);
  assert.match(call[2].input, /additionalProperties/);
  assert.deepEqual(result.structured, triage);
  assert.equal(result.sessionId, 'session-1');
  assert.equal(result.usage, null);
}));

test('repair applies validated output and permits an explicit model override', () => fixture(async (options) => {
  await writeFile(options.schemaPath, JSON.stringify(REPAIR_REPORT_SCHEMA));
  const result = await executeCursor({ ...options, triage: false, model: 'account-model', parseReport: parseRepairReport,
    run: async (_, args) => { assert.ok(args.includes('--force')); assert.equal(args[args.indexOf('--model') + 1], 'account-model'); return { exitCode: 0, stdout: terminal(repair), stderr: '' }; } });
  assert.equal(result.structured.changeSummary, repair.changeSummary);
}));

test('validates the final assistant JSON confirmed inside Cursor aggregate terminal output', () => fixture(async (options) => {
  const text = JSON.stringify(triage);
  const assistant = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } }) + '\n';
  const result = await executeCursor({ ...options, run: async () => ({ exitCode: 0, stdout: assistant + JSON.stringify({
    type: 'result', subtype: 'success', is_error: false, result: `Inspecting evidence.\n\n${text}\n`,
  }), stderr: '' }) });
  assert.deepEqual(result.structured, triage);
}));

for (const [name, output] of [
  ['missing required schema field', () => terminal({ ...triage, headline: undefined })],
  ['unexpected schema property', () => terminal({ ...triage, unauthorized: true })],
  ['semantic failure', () => terminal({ ...triage, reasoning: ' ' })],
  ['missing terminal', () => JSON.stringify({ type: 'assistant', message: { content: [{ text: JSON.stringify(triage) }] } })],
  ['duplicate terminal', () => terminal(triage) + terminal(triage)],
  ['truncated stream', () => terminal(triage).slice(0, -20)],
  ['error terminal', () => JSON.stringify({ type: 'result', subtype: 'error', is_error: true, result: JSON.stringify(triage) })],
  ['oversized report', () => terminal({ ...triage, reasoning: 'x'.repeat(100_001) })],
]) test(`rejects ${name} without accepting a patch`, () => fixture(async (options) => {
  await assert.rejects(executeCursor({ ...options, run: async () => ({ exitCode: 0, stdout: output(), stderr: '' }) }), /invalid structured report/);
}));

test('failed CLI cannot authorize edits even with a valid terminal report', () => fixture(async (options) => {
  const result = await executeCursor({ ...options, run: async () => ({ exitCode: 1, stdout: terminal(triage), stderr: 'Authentication expired' }) });
  assert.equal(result.structured, null);
  assert.equal(result.report, '');
}));

test('final report survives bounded diagnostic capture and is not replayed', () => fixture(async (options) => {
  const result = await executeCursor({ ...options, run: async (_, __, call) => {
    for (let i = 0; i < 100; i++) call.onStdout(JSON.stringify({ type: 'assistant', message: { content: [{ text: 'x'.repeat(6000) }] } }) + '\n');
    call.onStdout(terminal(triage));
    return { exitCode: 0, stdout: 'truncated diagnostic text', stderr: '', truncated: true };
  } });
  assert.equal(result.structured.headline, triage.headline);
}));

test('interruption reports unknown usage without private-session scraping', () => fixture(async (options) => {
  let usage = 'not called';
  await assert.rejects(executeCursor({ ...options, onUsage: (value) => { usage = value; }, run: async () => { throw new Error('timed out'); } }), /timed out/);
  assert.equal(usage, null);
}));

test('measured terminal usage reaches the callback and return value exactly once', () => fixture(async (options) => {
  const seen = [];
  const result = await executeCursor({ ...options, onUsage: (value) => seen.push(value), run: async () => ({ exitCode: 0, stdout: terminal(triage, probeUsage) }) });
  assert.deepEqual(seen, [measuredUsage]);
  assert.deepEqual(result.usage, measuredUsage);
  assert.deepEqual(result.structured, triage);
}));

test('measured usage is retained for a failed CLI exit without authorizing a patch', () => fixture(async (options) => {
  let callback = 'not called';
  const result = await executeCursor({ ...options, onUsage: (value) => { callback = value; }, run: async () => ({ exitCode: 1, stdout: terminal(triage, probeUsage), stderr: 'usage allowance reached' }) });
  assert.deepEqual(callback, measuredUsage);
  assert.deepEqual(result.usage, measuredUsage);
  assert.equal(result.structured, null);
  assert.equal(result.report, '');
}));

test('unknown terminal usage stays null without weakening report validation', () => fixture(async (options) => {
  for (const usage of [undefined, null, [], 'tokens', { inputTokens: -5 }, { inputTokens: 5_514, cacheReadTokens: 'many' }]) {
    const result = await executeCursor({ ...options, run: async () => ({ exitCode: 0, stdout: terminal(triage, usage) }) });
    assert.deepEqual(result.structured, triage);
    assert.equal(result.usage, null);
  }
}));

test('batch triage retains exact item coverage after schema validation', () => fixture(async (options) => {
  await writeFile(options.schemaPath, JSON.stringify(caseTriageSchema(REPAIR_TRIAGE_SCHEMA)));
  const findings = { findings: [{ itemId: 1, triage }, { itemId: 1, triage }] };
  await assert.rejects(executeCursor({ ...options, parseReport: (value) => parseCaseTriages(value, [1, 2], parseRepairTriage),
    run: async () => ({ exitCode: 0, stdout: terminal(findings), stderr: '' }) }), /invalid structured report/);
}));

test('a report containing the configured credential cannot be persisted', () => fixture(async (options) => {
  await assert.rejects(executeCursor({ ...options, env: { CURSOR_API_KEY: 'synthetic-secret' },
    run: async () => ({ exitCode: 0, stdout: terminal({ ...triage, reasoning: 'synthetic-secret' }), stderr: '' }) }), /invalid structured report/);
}));

test('diagnostics receive the actual assembled input including schema and image references', () => fixture(async (options) => {
  let preview, actual;
  const result = await executeCursor({ ...options, images: ['/work/evidence.png'], onInput: (value) => { preview = value; },
    run: async (_, __, call) => { actual = call.input; return { exitCode: 0, stdout: terminal(triage) }; } });
  assert.equal(preview, actual);
  assert.match(preview, /\/work\/evidence.png/);
  assert.match(preview, /JSON Schema/);
  assert.deepEqual(result.structured, triage);
}));
test('a broken optional prompt observer cannot change the repair result', () => fixture(async (options) => {
  const result = await executeCursor({ ...options, onInput: () => { throw new Error('trace unavailable'); },
    run: async () => ({ exitCode: 0, stdout: terminal(triage) }) });
  assert.deepEqual(result.structured, triage);
}));
