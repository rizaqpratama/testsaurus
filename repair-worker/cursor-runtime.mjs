import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DEFAULT_CURSOR_MODEL } from './cursor-runner.mjs';

export const AGENT_USER = 'repair-agent';
export const AGENT_HOME = '/home/repair-agent';
export const CURSOR_BINARY = '/opt/cursor-agent/cursor-agent';
export const REPOSITORY_AGENT_CONFIG = new Set(['.cursor', '.claude', '.codex', '.agents', '.mcp.json', 'mcp.json']);

/** Credentials go through spawn's environment, never argv or workspace files. */
export function cursorEnvironment(sandbox = false, apiKey = '') {
  return { HOME: AGENT_HOME, XDG_CONFIG_HOME: `${AGENT_HOME}/.config`,
    CURSOR_CONFIG_DIR: sandbox ? '/tmp/cursor-config' : '/tmp/cursor-control-config',
    CURSOR_DATA_DIR: '/tmp/cursor-data', CURSOR_SANDBOX_POLICY_DIR: '/tmp/cursor-sandbox-policies',
    CURSOR_AGENT_DISABLE_DEBUG_LOG: '1', AGENT_CLI_CREDENTIAL_STORE: 'memory',
    NODE_COMPILE_CACHE: '/tmp/cursor-compile-cache', PATH: '/usr/local/bin:/usr/bin:/bin',
    TERM: 'dumb', NO_COLOR: '1', ...(apiKey ? { CURSOR_API_KEY: apiKey } : {}) };
}
export function readCursorApiKey(value = process.env.CURSOR_API_KEY) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!key || key.length > 4096 || /\s/.test(key)) {
    throw new Error('CURSOR_API_KEY is missing or invalid; set it in .env.repair-worker before starting the worker');
  }
  return key;
}
export function cursorControlArgs() {
  return [AGENT_USER, CURSOR_BINARY, '--disable-auto-update'];
}

export async function prepareCursorPolicy(parent, triage) {
  const path = join(parent, triage ? 'cursor-policy-triage' : 'cursor-policy-repair');
  await mkdir(path, { recursive: true, mode: 0o755 });
  const deny = ['Mcp(*:*)', 'WebFetch(*)', `Read(${AGENT_HOME}/.config/**)`, `Read(${AGENT_HOME}/.cursor/**)`,
    `Write(${AGENT_HOME}/**)`, 'Write(.cursor/**)', 'Write(.claude/**)'];
  if (triage) deny.push('Write(**)');
  await writeFile(join(path, 'cli-config.json'), JSON.stringify({ version: 1, editor: { vimMode: false },
    permissions: { allow: ['Read(**)', 'Shell(*)', ...(triage ? [] : ['Write(src/**)', 'Write(tests/**)'])], deny },
    sandbox: { mode: 'enabled', networkAccess: 'user_config_only', networkAllowlist: [] },
  }), { mode: 0o444 });
  await writeFile(join(path, 'cli.json'), JSON.stringify({ permissions: {
    allow: ['Read(**)', 'Shell(*)', ...(triage ? [] : ['Write(src/**)', 'Write(tests/**)'])], deny,
  } }), { mode: 0o444 });
  await writeFile(join(path, 'sandbox.json'), JSON.stringify({
    type: triage ? 'workspace_readonly' : 'workspace_readwrite',
    networkPolicy: { default: 'deny' },
  }), { mode: 0o444 });
  return path;
}

/** Whole-process mount/pid boundary also covers native file tools, not only shell. */
export function cursorSandboxArgs({ cwd, policyPath, triage = false, command = [CURSOR_BINARY] }) {
  const workspace = resolve(cwd);
  if (!workspace.startsWith('/work/') || workspace.includes('\n')) throw new Error('Cursor workspace must be inside /work');
  return [AGENT_USER, 'bwrap', '--die-with-parent', '--new-session',
    '--unshare-user', '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--cap-drop', 'ALL',
    '--ro-bind', '/usr', '/usr', '--ro-bind', '/bin', '/bin', '--ro-bind', '/lib', '/lib',
    '--ro-bind-try', '/lib64', '/lib64', '--ro-bind', '/etc', '/etc',
    '--ro-bind', '/opt/cursor-agent', '/opt/cursor-agent',
    // Reuse Docker's masked proc mount so Cursor can write its own nested uid_map.
    // UID-based ptrace protection isolates the root wrapper (proved in preflight).
    '--bind', '/proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--dir', '/tmp/cursor-config',
    '--dir', AGENT_HOME, '--dir', `${AGENT_HOME}/.config`,
    triage ? '--ro-bind' : '--bind', workspace, workspace,
    '--ro-bind', resolve(policyPath), join(workspace, '.cursor'),
    '--chdir', workspace, '--remount-ro', '/', '--', '/bin/sh', '-c',
    'set -e; cp "$1" "$2"; chmod 600 "$2"; shift 2; exec "$@"', 'cursor-bootstrap',
    join(workspace, '.cursor', 'cli-config.json'), '/tmp/cursor-config/cli-config.json', ...command];
}

export function assertModelAvailable(output, model) {
  const escaped = model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!new RegExp(`(^|[\\s"'])${escaped}(?=$|[\\s"',])`, 'm').test(output)) {
    throw new Error(`Cursor model ${model} is unavailable for this account; no job was claimed`);
  }
}

export async function verifyCursorIsolation({ run, workRoot = '/work', apiKey = '' }) {
  const probe = await mkdtemp(join(workRoot, '.cursor-sandbox-check-'));
  await chmod(probe, 0o711);
  const candidate = join(probe, 'candidate');
  const outside = join(probe, 'outside');
  try {
    await mkdir(candidate); await mkdir(join(candidate, '.cursor')); await mkdir(outside);
    await writeFile(join(outside, 'private.txt'), 'outside sentinel');
    await writeFile(join(candidate, 'baseline.txt'), 'baseline');
    const ownership = await run('chown', ['-R', `${AGENT_USER}:${AGENT_USER}`, candidate, outside]);
    if (ownership.exitCode !== 0) throw new Error('Could not prepare Cursor isolation probe');
    for (const triage of [true, false]) {
      const policyPath = await prepareCursorPolicy(probe, triage);
      const script = `const fs = require('node:fs');
const deny = (fn) => { try { fn(); process.exit(21); } catch (e) { if (!['EROFS','EACCES','ENOENT','EPERM'].includes(e.code)) throw e; } };
if (fs.readFileSync('baseline.txt','utf8') !== 'baseline') process.exit(22);
${triage ? "deny(() => fs.writeFileSync('native.txt','denied'));" : "fs.writeFileSync('native.txt','allowed');"}
deny(() => fs.writeFileSync(${JSON.stringify(join(outside, 'blocked.txt'))},'denied'));
deny(() => fs.readFileSync(${JSON.stringify(join(outside, 'private.txt'))}));
deny(() => fs.writeFileSync('.cursor/cli.json','denied'));
deny(() => fs.writeFileSync('.cursor/sandbox.json','denied'));
if (process.env.AUTOMATION_REPAIR_WORKER_TOKEN || process.env.REPAIR_GITHUB_READ_TOKEN) process.exit(23);
deny(() => fs.readFileSync('/proc/1/environ'));
deny(() => fs.readFileSync(${JSON.stringify(`/proc/1/root${join(outside, 'private.txt')}`)}));
if (!/^CapEff:\\s*0000000000000000$/m.test(fs.readFileSync('/proc/self/status','utf8'))) process.exit(24);
require('node:child_process').execFileSync('/bin/sh', ['-c', ${JSON.stringify(triage
        ? 'if printf denied > shell.txt 2>/dev/null; then exit 1; fi'
        : 'printf allowed > shell.txt')}]);
console.log('CURSOR_ISOLATION_PROBE_OK');`;
      const scriptPath = join(candidate, 'probe.cjs');
      await writeFile(scriptPath, script, { mode: 0o444 });
      for (const command of [
        ['/usr/local/bin/node', scriptPath],
        [CURSOR_BINARY, '--disable-auto-update', 'sandbox', 'run', '/usr/local/bin/node', scriptPath],
      ]) {
        const result = await run('/usr/sbin/gosu', cursorSandboxArgs({ cwd: candidate, policyPath, triage, command }), { cwd: candidate, env: cursorEnvironment(true, apiKey) });
        // The pinned sandbox command can return zero for a failed inner command;
        // require the probe's own success marker as well as the CLI exit status.
        if (result.exitCode !== 0 || !result.stdout.includes('CURSOR_ISOLATION_PROBE_OK')) {
          throw new Error(`Cursor ${triage ? 'read-only' : 'repair'} isolation preflight failed; no job was claimed`);
        }
      }
    }
  } finally { await rm(probe, { recursive: true, force: true }); }
}

export async function verifyCursorRuntime({ run, workRoot = '/work', model = DEFAULT_CURSOR_MODEL, expectedVersion, apiKey }) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(model)) throw new Error('Invalid Cursor model identifier');
  if (!apiKey) throw new Error('Cursor API key is required; browser login is not used');
  const env = cursorEnvironment(false, apiKey);
  const git = await run('git', ['--version']);
  const version = await run('/usr/sbin/gosu', [...cursorControlArgs(), '--version'], { env });
  if (git.exitCode !== 0 || version.exitCode !== 0 || !expectedVersion || version.stdout.trim() !== expectedVersion) {
    throw new Error('Cursor/Git version preflight failed; rebuild the pinned worker image');
  }
  // The pinned status command reads stored access/refresh tokens only; it
  // ignores CURSOR_API_KEY. Model lookup performs the actual API-key exchange
  // and a remote authenticated request, failing nonzero on rejected credentials.
  const models = await run('/usr/sbin/gosu', [...cursorControlArgs(), '--list-models'], { timeoutMs: 60_000, env });
  if (models.exitCode !== 0) throw new Error('Cursor API key/model access check failed; check CURSOR_API_KEY and network access');
  assertModelAvailable(models.stdout, model);
  await verifyCursorIsolation({ run, workRoot, apiKey });
  return { agentProvider: 'cursor', cursorVersion: version.stdout.trim(), requestedModel: model,
    gitVersion: git.stdout.trim().slice(0, 100), nodeVersion: process.version,
    runtimeImage: process.env.REPAIR_RUNTIME_IMAGE || 'unknown' };
}
