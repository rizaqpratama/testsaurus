import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assertModelAvailable, readCursorApiKey, cursorEnvironment, cursorControlArgs, cursorSandboxArgs, prepareCursorPolicy, REPOSITORY_AGENT_CONFIG, verifyCursorRuntime } from './cursor-runtime.mjs';

test('whole-process sandbox mounts only the workspace and trusted policy', () => {
  const args = cursorSandboxArgs({ cwd: '/work/job/candidate', policyPath: '/work/job/policy', triage: true });
  assert.ok(args.includes('--unshare-pid'));
  assert.ok(args.includes('--unshare-user'));
  assert.ok(args.includes('--remount-ro'));
  const index = args.indexOf('/work/job/candidate');
  assert.equal(args[index - 1], '--ro-bind');
  assert.equal(args.includes('/work/job/trusted'), false);
  assert.equal(args.includes('--ro-bind / /'), false);
  assert.equal(args.includes('AUTOMATION_REPAIR_WORKER_TOKEN'), false);
  assert.equal(args.includes('/home/repair-agent/.config/cursor'), false);
  assert.equal(args.includes('/run/secrets/cursor_api_key'), false);
  assert.equal(cursorSandboxArgs({ cwd: '/work/job/candidate', policyPath: '/work/job/policy' }).includes('--bind'), true);
  assert.throws(() => cursorSandboxArgs({ cwd: '/root', policyPath: '/work/policy' }), /inside \/work/);
});
test('runtime control uses a fixed binary and sanitized spawn environment without credentials in argv', () => {
  const args = cursorControlArgs();
  const env = cursorEnvironment(false, 'test-cursor-secret');
  assert.equal(env.CURSOR_API_KEY, 'test-cursor-secret');
  assert.equal(env.AUTOMATION_REPAIR_WORKER_TOKEN, undefined);
  assert.equal(env.REPAIR_GITHUB_READ_TOKEN, undefined);
  assert.equal(JSON.stringify(args).includes('test-cursor-secret'), false);
  assert.equal(env.CURSOR_CONFIG_DIR, '/tmp/cursor-control-config');
  assert.ok(args.includes('--disable-auto-update'));
  assert.equal(args.includes('codex'), false);
});
test('model preflight does not mistake fast or similarly named models for Composer 2.5', () => {
  assert.doesNotThrow(() => assertModelAvailable('composer-2.5 - Composer 2.5', 'composer-2.5'));
  assert.throws(() => assertModelAvailable('composer-2.5-fast - Composer 2.5 Fast', 'composer-2.5'), /unavailable/);
});
test('API key preflight uses live model lookup and rejects failure even with a model name in output', async () => {
  const calls = [];
  await assert.rejects(verifyCursorRuntime({ expectedVersion: '2026.10.16-e3cb207', apiKey: 'test-cursor-secret', run: async (command, args, options) => {
    calls.push({args, options});
    return { exitCode: args.includes('--list-models') ? 1 : 0,
      stdout: command === 'git' ? 'git 2' : args.includes('--list-models') ? 'composer-2.5' : '2026.10.16-e3cb207', stderr: '' };
  } }), /API key\/model access check failed/);
  assert.equal(calls.some(({args}) => args.includes('status')), false);
  const call = calls.find(({args}) => args.includes('--list-models'));
  assert.equal(call.options.env.CURSOR_API_KEY, 'test-cursor-secret');
  assert.equal(call.options.env.AGENT_CLI_CREDENTIAL_STORE, 'memory');
  assert.equal(JSON.stringify(call.args).includes('test-cursor-secret'), false);
});
test('trusted policies do not load browser billing or tool settings', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'cursor-policy-'));
  try {
    const settings = join(parent, 'settings.json');
    await writeFile(settings, JSON.stringify({ authInfo: { activeTeamId: 123, email: 'private@example.com' }, permissions: { allow: ['Mcp(*:*)'] }, hooks: ['danger'] }));
    const path = await prepareCursorPolicy(parent, true, settings);
    const config = JSON.parse(await readFile(join(path, 'cli-config.json'), 'utf8'));
    assert.equal(config.authInfo, undefined);
    assert.ok(config.permissions.deny.includes('Mcp(*:*)'));
    assert.ok(config.permissions.deny.includes('Write(**)'));
    assert.equal(config.hooks, undefined);
    const sandbox = JSON.parse(await readFile(join(path, 'sandbox.json'), 'utf8'));
    assert.equal(sandbox.type, 'workspace_readonly');
    for (const name of ['.cursor', '.claude', '.agents', '.mcp.json']) assert.ok(REPOSITORY_AGENT_CONFIG.has(name));
  } finally { await rm(parent, { recursive: true, force: true }); }
});

test('missing API key never falls back to browser authentication', async () => {
  await assert.rejects(verifyCursorRuntime({ run: () => { throw new Error('must not run'); } }), /API key is required/);
});
test('reads CURSOR_API_KEY from the environment and validates without exposing values', () => {
  const previous = process.env.CURSOR_API_KEY;
  try {
    process.env.CURSOR_API_KEY = 'crsr_synthetic_key_only';
    assert.equal(readCursorApiKey(), 'crsr_synthetic_key_only');
    assert.equal(readCursorApiKey('  crsr_synthetic_key_only  '), 'crsr_synthetic_key_only');
    for (const invalid of ['', 'private key with whitespace', 'x'.repeat(4097)]) {
      assert.throws(() => readCursorApiKey(invalid), (error) => /set it in \.env\.repair-worker/.test(error.message)
        && (!invalid || !error.message.includes(invalid)));
    }
    delete process.env.CURSOR_API_KEY;
    assert.throws(() => readCursorApiKey(), /CURSOR_API_KEY is missing/);
  } finally {
    if (previous === undefined) delete process.env.CURSOR_API_KEY;
    else process.env.CURSOR_API_KEY = previous;
  }
});
