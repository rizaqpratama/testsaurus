import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProcessRunner } from './process-runner.mjs';

test('preserves partial output and reports overflow instead of silently dropping a diff', async () => {
  const { run } = createProcessRunner();
  let streamed = '';
  const result = await run(process.execPath, ['-e', 'process.stdout.write("abcdefghij")'], { captureLimit: 5, onStdout: (chunk) => { streamed += chunk; } });
  assert.equal(streamed, 'abcdefghij');
  assert.equal(result.stdout, 'abcde');
  assert.equal(result.truncated, true);
});
test('supplies prompts on stdin without putting evidence in process arguments', async () => {
  const { run } = createProcessRunner();
  const result = await run(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { input: 'failure evidence' });
  assert.equal(result.stdout, 'failure evidence');
});
test('forces a subprocess that ignores SIGTERM to stop', async () => {
  const runner = createProcessRunner({ terminationGraceMs: 30 });
  const pending = runner.run(process.execPath, ['-e', 'process.on("SIGTERM",()=>{}); console.log("ready"); setInterval(()=>{},1000)'], { timeoutMs: 150 });
  await assert.rejects(pending, /timed out/);
});
test('explicit cancellation forces a resistant subprocess to stop', async () => {
  const runner = createProcessRunner({ terminationGraceMs: 30 });
  const pending = runner.run(process.execPath, ['-e', 'process.on("SIGTERM",()=>{}); console.log("ready"); setInterval(()=>{},1000)'], {
    onStdout: (chunk) => { if (chunk.toString().includes('ready')) runner.stop(); },
  });
  await assert.rejects(pending, /SIGKILL/);
});
