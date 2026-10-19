import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('./manual-ingest.mjs', import.meta.url));
const report = '<testsuite><testcase name="Login"><failure message="Failed"/></testcase></testsuite>';

async function fixture(t, handle = () => ({})) {
  const dir = await mkdtemp(join(tmpdir(), 'testsaurus-ingest-test-'));
  const requests = [];
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) };
      requests.push(request);
      const data = await handle(request);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: error.message }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const file = join(dir, 'junit.xml');
  await writeFile(file, report);
  return {
    dir, file, requests,
    async run(args, env = {}) {
      const child = spawn(process.execPath, [script, '--run', '1', '--base', `http://127.0.0.1:${server.address().port}`, '--envFile', join(dir, 'unused.env'), ...args], {
        cwd: dir,
        env: { ...process.env, TESTSAURUS_API_KEY: 'synthetic-test-key', TESTSAURUS_TOKEN: '', TMPDIR: dir, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => { stdout += chunk; });
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      const [code] = await once(child, 'close');
      return { code, stdout, stderr };
    },
  };
}

for (const [name, args, message] of [
  ['missing report file', ['--file', 'missing.xml'], /ENOENT/],
  ['missing source', [], /Provide --ghRun/],
  ['invalid GitHub reference', ['--ghRun', 'invalid'], /Cannot parse/],
  ['bare GitHub id without repository', ['--ghRun', '123'], /needs --repo/],
]) {
  test(`${name} fails before creating a build`, async (t) => {
    const f = await fixture(t);
    const result = await f.run(args);
    assert.equal(result.code, 1);
    assert.match(result.stderr, message);
    assert.deepEqual(f.requests, []);
  });
}

test('artifact download failure creates no build and cleans its temporary directory', async (t) => {
  const f = await fixture(t);
  await writeFile(join(f.dir, 'gh'), `#!/usr/bin/env node
if (process.argv[2] === 'api') {
  console.log(JSON.stringify(process.argv[3].endsWith('/artifacts')
    ? { artifacts: [{ name: 'junit-xml' }] } : { status: 'completed' }));
} else { console.error('Synthetic download failure'); process.exitCode = 1; }
`, { mode: 0o700 });
  const result = await f.run(['--ghRun', '123', '--repo', 'test/repo'], {
    PATH: [f.dir, dirname(process.execPath), process.env.PATH].join(delimiter),
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Synthetic download failure/);
  assert.deepEqual(f.requests, []);
  assert.equal((await readdir(f.dir)).some((name) => name.startsWith('testsaurus-ingest-')), false);
});

for (const noNewBuild of [false, true]) {
  test(`pins upload, summary, and repair despite concurrent builds (noNewBuild=${noNewBuild})`, async (t) => {
    const expected = noNewBuild ? 10 : 11;
    const execution = (id) => ({ id, executionIndex: id, status: 'created' });
    let current = 10;
    let uploadedExecution;
    let repairedExecution;
    let uploadedReport;
    const f = await fixture(t, async (req) => {
      if (req.url === '/test-runs/1' && req.method === 'GET') {
        const response = { projectId: 2, currentExecution: execution(current) };
        if (noNewBuild) current = 12;
        return response;
      }
      if (req.url === '/test-runs/1/executions' && req.method === 'POST') {
        current = 12; // Another build becomes current before this response is used.
        return { projectId: 2, currentExecution: execution(11) };
      }
      if (req.url === '/runs/ingest?runId=1') {
        const form = await new Response(req.body, { headers: { 'Content-Type': req.headers['content-type'] } }).formData();
        uploadedExecution = Number(form.get('executionId') ?? current);
        uploadedReport = await form.get('file').text();
        current = 13; // Also advance between upload and summary / repair creation.
        return { currentExecution: execution(current) };
      }
      if (req.url.startsWith('/test-runs/1/executions/')) {
        const id = Number(req.url.split('/').at(-1));
        return { ...execution(id), items: [{ executionStatus: 'failed' }], repairReportsReadyAt: '2026-10-19T00:00:00Z' };
      }
      if (req.url === '/test-runs/1/automation-repairs') {
        repairedExecution = JSON.parse(req.body).executionId;
        return { id: 14, status: 'queued', attemptCount: 0 };
      }
      throw new Error(`Unexpected request ${req.method} ${req.url}`);
    });
    const result = await f.run(['--file', f.file, ...(noNewBuild ? ['--noNewBuild'] : [])]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(uploadedExecution, expected);
    assert.equal(repairedExecution, expected);
    assert.equal(uploadedReport, report);
    assert.match(result.stdout, new RegExp(`Ingested into build #${expected} \\(id ${expected}\\)`));
    assert.ok(f.requests.some((req) => req.url === `/test-runs/1/executions/${expected}`));
    assert.equal(f.requests.filter((req) => req.method === 'GET' && req.url === '/test-runs/1').length, 1);
    assert.equal(f.requests.filter((req) => req.method === 'POST' && req.url === '/test-runs/1/executions').length, noNewBuild ? 0 : 1);
  });
}

test('status remains read-only and requires no report input', async (t) => {
  const f = await fixture(t, () => []);
  const result = await f.run(['--status']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(f.requests.length, 2);
  assert.ok(f.requests.every((req) => req.method === 'GET'));
});

test('help documents the scopes needed by its read and write calls', async (t) => {
  const f = await fixture(t);
  const result = await f.run(['--help']);
  assert.equal(result.code, 0);
  for (const scope of ['read_test_runs', 'write_test_runs', 'execute_test_runs']) assert.ok(result.stdout.includes(scope));
  assert.deepEqual(f.requests, []);
});
