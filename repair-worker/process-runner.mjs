import { spawn } from 'node:child_process';

/** Every active process tree is cancelled, including parallel triage batches. */
export function createProcessRunner({ terminationGraceMs = 5000 } = {}) {
  const active = new Set();
  function killGroup(child, signal) { try { process.kill(-child.pid, signal); } catch {} }
  function stop() { for (const handle of active) handle.terminate(); }
  async function run(command, args, { cwd, env, timeoutMs = 30000, captureLimit = 100000, input, onStdout } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { cwd, env: env ?? process.env, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], detached: true });
      let killTimer;
      let timedOut = false;
      const handle = { terminate() {
        killGroup(child, 'SIGTERM');
        killTimer ??= setTimeout(() => killGroup(child, 'SIGKILL'), terminationGraceMs);
      } };
      active.add(handle);
      let outputBytes = 0;
      let overflow = false;
      const out = [], err = [];
      function collect(target, chunk) {
        const remaining = Math.max(0, captureLimit - outputBytes);
        if (chunk.length > remaining) overflow = true;
        if (remaining) target.push(chunk.subarray(0, remaining));
        outputBytes += chunk.length;
      }
      child.stdout.on('data', (chunk) => { onStdout?.(chunk); collect(out, chunk); });
      child.stderr.on('data', (chunk) => collect(err, chunk));
      if (input !== undefined) { child.stdin.on('error', () => {}); child.stdin.end(input); }
      const timer = setTimeout(() => { timedOut = true; handle.terminate(); }, timeoutMs);
      function cleanup() {
        clearTimeout(timer); clearTimeout(killTimer);
        killGroup(child, 'SIGKILL'); // Do not retain background descendants after the command ends.
        active.delete(handle);
      }
      child.on('error', (error) => { cleanup(); reject(error); });
      child.on('close', (code, signal) => {
        cleanup();
        if (timedOut) return reject(Object.assign(new Error(`${command} timed out after ${timeoutMs} ms`),{code:'PROCESS_TIMEOUT'}));
        if (signal && signal !== 'SIGTERM') return reject(new Error(`${command} was stopped by ${signal}`));
        resolve({ exitCode: code ?? 1, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'), truncated: overflow });
      });
    });
  }
  return { run, stop };
}
