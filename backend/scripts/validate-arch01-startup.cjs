// Runs the real main.js for two committed revisions against disposable services.
// Usage from repo root: node backend/scripts/validate-arch01-startup.cjs [baseline] [candidate] [output-dir]
// Requires existing workspace dependencies, Docker, openssl and the images below.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { Pool } = require('pg');
const yaml = require('js-yaml');
const { S3Client, HeadBucketCommand } = require('@aws-sdk/client-s3');

const repo = path.resolve(__dirname, '../..');
const [baseline = '9614f27', candidate = 'HEAD', outputArgument, schemaDeltaArgument] = process.argv.slice(2);
const schemaDelta = schemaDeltaArgument ? JSON.parse(fs.readFileSync(path.resolve(schemaDeltaArgument), 'utf8')) : null;
if (schemaDelta) {
  assert.deepEqual(Object.keys(schemaDelta).sort(), ['addedMigrations', 'renamedTables']);
  assert.ok(Array.isArray(schemaDelta.addedMigrations) && schemaDelta.addedMigrations.every((name) => typeof name === 'string'));
  assert.ok(Array.isArray(schemaDelta.renamedTables) && schemaDelta.renamedTables.every((entry) => typeof entry.from === 'string' && typeof entry.to === 'string'));
}
const output = outputArgument ? path.resolve(outputArgument) : fs.mkdtempSync(path.join(os.tmpdir(), 'arch01-evidence-'));
fs.mkdirSync(output, { recursive: true });
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'arch01-startup-'));
const images = {
  postgres: 'pgvector/pgvector:0.8.2-pg18-trixie',
  storage: 'rustfs/rustfs@sha256:9ca9559533b537d10482fe923288b676ad08f92a7069d9a17327fbae3cab688b',
};
const suffix = crypto.randomBytes(5).toString('hex');
const containers = [];
const children = new Set();
const connections = new Set();
let authServer;
let admin;
let jwksRequests = 0;
const command = (file, args, cwd = repo) => execFileSync(file, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (...args) => command('git', args);
const docker = (...args) => command('docker', args);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
// Object-key and OpenAPI enum order are nonsemantic. TypeScript's Swagger plugin
// can reorder union members when the import graph changes; compare every allowed
// enum value exactly while retaining order for all other arrays.
const canonical = (value, property) => Array.isArray(value)
  ? (property === 'enum' && value.every((item) => item === null || ['string', 'number', 'boolean'].includes(typeof item))
    ? [...value].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
    : value.map((item) => canonical(item)))
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key], key)])) : value;
const hashJson = (value) => sha(JSON.stringify(canonical(value)));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitFor(probe, label) {
  const deadline = Date.now() + 45000;
  let last;
  while (Date.now() < deadline) {
    try { if (await probe()) return; } catch (error) { last = error; }
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${label}: ${last?.message ?? 'not ready'}`);
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    await once(child, 'exit');
  }
  children.delete(child);
}

function snapshot(ref, label) {
  const directory = path.join(temporary, label);
  fs.mkdirSync(directory);
  const archive = path.join(temporary, `${label}.tar`);
  git('archive', '--format=tar', `--output=${archive}`, ref, 'backend', 'shared', 'docs', 'package.json', 'AGENTS.md');
  command('tar', ['-xf', archive, '-C', directory]);
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(directory, 'node_modules'), 'dir');
  const localPackage = path.join(directory, 'backend/node_modules/@testsaurus');
  fs.mkdirSync(localPackage, { recursive: true });
  fs.symlinkSync(path.join(directory, 'shared'), path.join(localPackage, 'shared'), 'dir');
  console.log(`Building clean ${label} snapshot: ${git('rev-parse', ref)}`);
  command(process.execPath, [path.join(repo, 'node_modules/typescript/bin/tsc')], path.join(directory, 'shared'));
  // Invoke the installed compiler directly: archived revisions do not carry Yarn's install-state cache.
  const build = command(process.execPath, [path.join(repo, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'], path.join(directory, 'backend'));
  fs.writeFileSync(path.join(output, `${label}-build.log`), `${build}\n`);
  return directory;
}

function start(directory, env, label) {
  const child = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: path.join(directory, 'backend'), env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.add(child);
  let logs = '';
  const logFile = path.join(output, `${label}-startup.log`);
  const append = (chunk) => {
    const text = chunk.toString().replace(/\x1b\[[0-9;]*m/g, '');
    logs += text;
    fs.appendFileSync(logFile, text);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  return { child, logs: () => logs };
}

function routes(logs) {
  return [...logs.matchAll(/Mapped \{([^}]+)\} route/g)].map((match) => match[1]).sort();
}

async function request(base, route, status, options = {}) {
  const response = await fetch(`${base}${route}`, { ...options, signal: AbortSignal.timeout(10000) });
  const text = await response.text();
  assert.equal(response.status, status, `${options.method ?? 'GET'} ${route}: ${text}`);
  return JSON.parse(text);
}

async function validateRevision(ref, label, directory, configuration, privateKey) {
  const database = `arch01_${label}_${suffix}`;
  await admin.query(`CREATE DATABASE "${database}"`);
  const pool = new Pool({ ...configuration.database, database });
  connections.add(pool);
  const port = await freePort();
  // Explicit environment, clean archived cwd: no developer .env or real credentials.
  const env = {
    PATH: process.env.PATH, NODE_ENV: 'production', NO_COLOR: '1', PORT: String(port),
    FRONTEND_URL: 'http://127.0.0.1:3300',
    DB_HOST: '127.0.0.1', DB_PORT: String(configuration.database.port),
    DB_USERNAME: 'arch01', DB_PASSWORD: 'arch01-isolated', DB_NAME: database,
    S3_ENDPOINT: configuration.storageEndpoint, S3_REGION: 'us-east-1',
    S3_ACCESS_KEY: 'arch01storage', S3_SECRET_KEY: 'arch01-storage-secret', S3_BUCKET: `arch01-${label}-${suffix}`,
    AUTH0_DOMAIN: configuration.authDomain, AUTH0_AUDIENCE: 'https://arch01.invalid/api',
    NODE_EXTRA_CA_CERTS: path.join(temporary, 'cert.pem'),
    GOOGLE_API_KEY: 'arch01-startup-placeholder', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '',
    LLM_CREDENTIALS_ENCRYPTION_KEY: 'arch01-isolated-key', INTEGRATION_TOKENS_MASTER_KEY: 'arch01-isolated-key',
    LANGSMITH_TRACING: 'false', LANGSMITH_API_KEY: '', LANGCHAIN_TRACING_V2: 'false',
    JIRA_BASE_URL: '', JIRA_USER_EMAIL: '', JIRA_API_TOKEN: '', CONFLUENCE_BASE_URL: '',
    CUCUMBER_ACCESS_TOKEN: '', CUCUMBER_CLIENT_ID: '', CUCUMBER_UID: '',
  };
  const base = `http://127.0.0.1:${port}`;
  const boot = start(directory, env, label);
  await waitFor(async () => {
    if (boot.child.exitCode !== null) throw new Error(boot.logs());
    return (await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) })).ok;
  }, `${label} full backend startup (logs: ${output})`);
  assert.match(boot.logs(), /Nest application successfully started/);
  assert.match(boot.logs(), /pgvector extension ready, embedding service active/);
  assert.match(boot.logs(), /Parent chat graph compiled/);
  assert.match(boot.logs(), /Chat agent graph compiled/);
  const discovered = boot.logs().match(/Discovered and registered (\d+) task executor\(s\)/);
  assert.ok(discovered && Number(discovered[1]) > 0, 'Task discovery must register executors');
  assert.doesNotMatch(boot.logs(), /Failed to create bucket/);

  const checks = [];
  const health = await request(base, '/health', 200);
  assert.deepEqual(health.data, { status: 'ok' });
  assert.ok(Number.isFinite(Date.parse(health.meta.timestamp)));
  checks.push('health path, status and data/meta.timestamp envelope');
  await request(base, '/api/v1/health', 404);
  await request(base, '/api/v1/projects', 401);
  await request(base, '/api/v1/projects', 401, { headers: { authorization: 'Bearer invalid' } });
  checks.push('prefix exclusion and anonymous/invalid-JWT denial');

  const now = Math.floor(Date.now() / 1000);
  const encoded = [
    { alg: 'RS256', kid: 'arch01', typ: 'JWT' },
    {
      sub: 'arch01|startup',
      // Sync takes identity from these verified claims only (see identity/public/jwt-payload.ts).
      'https://testsaurus/email': 'arch01@example.invalid',
      'https://testsaurus/email_verified': true,
      iss: `https://${configuration.authDomain}/`,
      aud: env.AUTH0_AUDIENCE,
      iat: now,
      exp: now + 600,
    },
  ].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  const token = `${encoded}.${crypto.sign('RSA-SHA256', Buffer.from(encoded), privateKey).toString('base64url')}`;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  // The baseline revision still requires `email` in the body; newer revisions strip it and use the claims above.
  const user = await request(base, '/api/v1/users/sync', 201, {
    method: 'POST', headers, body: JSON.stringify({ email: 'arch01@example.invalid', name: 'Architecture validation' }),
  });
  await pool.query('UPDATE users SET "isSuperAdmin" = true WHERE id = $1', [user.data.id]);
  const me = await request(base, '/api/v1/users/me', 200, { headers });
  assert.equal(me.data.id, user.data.id);
  assert.ok(jwksRequests > 0);
  checks.push('real HTTPS JWKS retrieval, RS256 validation, user sync and database-backed user lookup');
  const capabilities = await request(base, '/api/v1/capabilities', 200, { headers });
  assert.equal(capabilities.data.semanticSearch, true);
  checks.push('real semantic-search provider reports enabled with pgvector');
  const projects = [];
  for (const name of ['allowed', 'denied']) {
    const result = await request(base, '/api/v1/projects', 201, {
      method: 'POST', headers, body: JSON.stringify({ name, slug: name }),
    });
    projects.push(result.data.id);
  }
  await request(base, '/api/v1/projects', 400, {
    method: 'POST', headers, body: JSON.stringify({ name: 'bad slug', slug: 'INVALID SLUG' }),
  });
  const tagPath = `/api/v1/projects/${projects[0]}/tags`;
  await request(base, tagPath, 201, { method: 'POST', headers, body: JSON.stringify({ name: 'arch01-tag' }) });
  const tags = await request(base, tagPath, 200, { headers });
  assert.equal(tags.data[0].name, 'arch01-tag');
  checks.push('project/default-suite creation, DTO rejection, tag persistence and readback');
  const scopeModule = ['identity/public/scopes.js', 'common/scopes.js']
    .map((relative) => path.join(directory, 'backend/dist/src', relative)).find((file) => fs.existsSync(file));
  assert.ok(scopeModule, 'Compiled canonical scopes module exists');
  const { Scope } = require(scopeModule);
  const key = await request(base, '/api/v1/users/me/api-keys', 201, {
    method: 'POST', headers, body: JSON.stringify({ name: 'arch01', scopes: [Scope.READ_TAGS], projectIds: [projects[0]] }),
  });
  const apiHeaders = { 'x-api-key': key.data.plainKey };
  await request(base, tagPath, 200, { headers: apiHeaders });
  await request(base, `/api/v1/projects/${projects[1]}/tags`, 403, { headers: apiHeaders });
  checks.push('database-backed API-key authentication and project-scope restriction');

  const s3 = new S3Client({ endpoint: env.S3_ENDPOINT, region: env.S3_REGION, forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY } });
  try {
    for (const Bucket of [env.S3_BUCKET, 'qa-reports']) await s3.send(new HeadBucketCommand({ Bucket }));
  } finally { s3.destroy(); }
  const { ConfigService } = require('@nestjs/config');
  const { S3StorageService } = require(path.join(directory, 'backend/dist/src/platform/storage/s3-storage.service.js'));
  const storage = new S3StorageService(new ConfigService(env));
  await storage.upload(Buffer.from('arch01-round-trip'), 'startup.txt', 'text/plain');
  const stored = await storage.getObjectBuffer('startup.txt');
  assert.equal(stored.buffer.toString(), 'arch01-round-trip');
  await storage.delete('startup.txt');
  checks.push('both real storage provider buckets ready; production StorageService upload/read/delete round trip');

  const openapi = await request(base, '/api/docs-json', 200);
  fs.writeFileSync(path.join(output, `${label}-openapi.json`), JSON.stringify(canonical(openapi), null, 2));
  const adapterRoutes = [];
  for (const route of ['/api/docs', '/api/yaml', '/api/docs-yaml']) {
    const response = await fetch(`${base}${route}`, { signal: AbortSignal.timeout(10000) });
    const body = await response.text();
    assert.equal(response.status, 200, `${route}: ${body}`);
    const contentType = response.headers.get('content-type');
    const yamlResponse = contentType?.includes('yaml');
    adapterRoutes.push({ route, status: response.status, contentType, comparison: yamlResponse ? 'canonical-yaml' : 'bytes', sha256: yamlResponse ? hashJson(yaml.load(body)) : sha(body) });
  }
  checks.push('Swagger UI bytes and canonical documents from both YAML spec endpoints compared across revisions (mapping order is not semantic)');
  const migrationNames = (await pool.query('SELECT name FROM migrations ORDER BY timestamp, name')).rows.map((row) => row.name);
  const tables = (await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")).rows.map((row) => row.tablename);
  assert.ok(tables.includes('checkpoints') && tables.includes('knowledge_chunks') && tables.includes('test_case_embeddings'));
  const scheduledJobs = (await pool.query('SELECT "jobType" FROM schedules ORDER BY "jobType"')).rows.map((row) => row.jobType);
  const registeredTasks = [...boot.logs().matchAll(/Registered task executor: ([\w-]+)/g)].map((match) => match[1]).sort();
  assert.equal(registeredTasks.length, Number(discovered[1]), 'Every discovered executor must be registered');
  const freshLogs = boot.logs();
  const originalRoutes = routes(freshLogs);
  assert.ok(originalRoutes.length > 100);
  await stop(boot.child);

  const restarted = start(directory, env, `${label}-restart`);
  await waitFor(async () => (await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) })).ok, `${label} restart`);
  assert.match(restarted.logs(), /LangGraph PostgresSaver checkpointer ready/);
  assert.doesNotMatch(restarted.logs(), /falling back to in-memory/);
  assert.deepEqual(routes(restarted.logs()), originalRoutes);
  assert.deepEqual(await request(base, tagPath, 200, { headers: apiHeaders }).then((body) => body.data), tags.data);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS count FROM migrations')).rows[0].count, migrationNames.length);
  checks.push('restart preserves routes, tag data and migration history; PostgreSQL checkpointers initialize without fallback');
  await stop(restarted.child);
  await pool.end();
  connections.delete(pool);
  return {
    ref: git('rev-parse', ref), fullStartup: true, restart: true, checks,
    routes: originalRoutes, routeCount: originalRoutes.length, routeSha256: hashJson(originalRoutes),
    openApiSha256: hashJson(openapi), openApiPathCount: Object.keys(openapi.paths).length, adapterRoutes,
    migrationNames, tables, scheduledJobs, registeredTasks,
    initializedContexts: ['Platform', 'Identity', 'TestManagement', 'TestExecution', 'Intelligence']
      .filter((name) => freshLogs.includes(`${name}Module dependencies initialized`)),
    freshStartupWarnings: freshLogs.split('\n').filter((line) => /WARN/.test(line)).map((line) => line.replace(/^.*?WARN\s+/, '')),
    restartWarnings: restarted.logs().split('\n').filter((line) => /WARN/.test(line)).map((line) => line.replace(/^.*?WARN\s+/, '')),
  };
}

async function main() {
  const cleanBaseline = snapshot(baseline, 'baseline');
  const cleanCandidate = snapshot(candidate, 'candidate');
  const standard = 'docs/architecture/testsaurus-backend-architecture-standard.md';
  assert.ok(fs.existsSync(path.join(cleanCandidate, standard)), 'Approved standard missing in clean snapshot');
  const publishedStandardSha256 = sha(fs.readFileSync(path.join(cleanCandidate, standard)));
  assert.equal(publishedStandardSha256, 'edfa5fbc9f74ec467f42711943592f1ccd722806a61c348aa2c70475bed14fd4');
  const pgName = `arch01-pg-${suffix}`;
  docker('run', '-d', '--rm', '--name', pgName, '--tmpfs', '/var/lib/postgresql', '-p', '127.0.0.1::5432',
    '-e', 'POSTGRES_USER=arch01', '-e', 'POSTGRES_PASSWORD=arch01-isolated', '-e', 'POSTGRES_DB=postgres', images.postgres);
  containers.push(pgName);
  const storageName = `arch01-storage-${suffix}`;
  docker('run', '-d', '--rm', '--name', storageName, '--tmpfs', '/data:rw,mode=1777', '--tmpfs', '/logs:rw,mode=1777',
    '-p', '127.0.0.1::9000', '-e', 'RUSTFS_ACCESS_KEY=arch01storage', '-e', 'RUSTFS_SECRET_KEY=arch01-storage-secret',
    '-e', 'RUSTFS_VOLUMES=/data', '-e', 'RUSTFS_CONSOLE_ENABLE=false', '-e', 'RUSTFS_OBS_LOG_DIRECTORY=/logs', images.storage);
  containers.push(storageName);
  const port = (name, internal) => Number(docker('port', name, internal).split(':').at(-1));
  const configuration = {
    database: { host: '127.0.0.1', port: port(pgName, '5432'), user: 'arch01', password: 'arch01-isolated' },
    storageEndpoint: `http://127.0.0.1:${port(storageName, '9000')}`,
  };
  admin = new Pool({ ...configuration.database, database: 'postgres' });
  await waitFor(async () => { await admin.query('SELECT 1'); return true; }, 'PostgreSQL');
  await waitFor(async () => (await fetch(`${configuration.storageEndpoint}/health`, { signal: AbortSignal.timeout(1000) })).ok, 'RustFS');
  command('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', path.join(temporary, 'key.pem'),
    '-out', path.join(temporary, 'cert.pem'), '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1']);
  const privateKey = crypto.createPrivateKey(fs.readFileSync(path.join(temporary, 'key.pem')));
  const jwk = { ...crypto.createPublicKey(privateKey).export({ format: 'jwk' }), kid: 'arch01', use: 'sig', alg: 'RS256' };
  authServer = https.createServer({ key: fs.readFileSync(path.join(temporary, 'key.pem')), cert: fs.readFileSync(path.join(temporary, 'cert.pem')) }, (req, res) => {
    if (req.url !== '/.well-known/jwks.json') { res.writeHead(404).end(); return; }
    jwksRequests += 1;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise((resolve) => authServer.listen(0, '127.0.0.1', resolve));
  configuration.authDomain = `127.0.0.1:${authServer.address().port}`;
  const baselineResult = await validateRevision(baseline, 'baseline', cleanBaseline, configuration, privateKey);
  console.log(`Baseline full startup and restart passed: ${baselineResult.routeCount} routes`);
  const candidateResult = await validateRevision(candidate, 'candidate', cleanCandidate, configuration, privateKey);
  assert.deepEqual(candidateResult.routes, baselineResult.routes);
  assert.equal(candidateResult.openApiSha256, baselineResult.openApiSha256);
  assert.deepEqual(candidateResult.adapterRoutes, baselineResult.adapterRoutes);
  const expectedMigrations = [...baselineResult.migrationNames, ...(schemaDelta?.addedMigrations ?? [])];
  const expectedTables = baselineResult.tables.map((table) => schemaDelta?.renamedTables.find((entry) => entry.from === table)?.to ?? table).sort();
  for (const rename of schemaDelta?.renamedTables ?? []) assert.ok(baselineResult.tables.includes(rename.from), `Expected source table absent: ${rename.from}`);
  assert.deepEqual(candidateResult.migrationNames, expectedMigrations);
  assert.deepEqual(candidateResult.tables, expectedTables);
  assert.deepEqual(candidateResult.registeredTasks, baselineResult.registeredTasks);
  assert.deepEqual(candidateResult.scheduledJobs, baselineResult.scheduledJobs);
  assert.equal(candidateResult.initializedContexts.length, 5);
  const evidence = {
    validatedAt: new Date().toISOString(), node: process.version,
    images: Object.fromEntries(Object.entries(images).map(([key, image]) => [key, JSON.parse(docker('image', 'inspect', image, '--format', '{{json .RepoDigests}}'))])),
    publishedStandardSha256, jwksRequests,
    baseline: baselineResult, candidate: candidateResult,
    schemaDelta,
    comparison: { routesIdentical: true, openApiIdentical: true, adapterRoutesIdentical: true, migrationHistoryIdentical: !schemaDelta, tablesIdentical: !schemaDelta, schemaMatchesDeclaredDelta: true, scheduledJobsIdentical: true, taskExecutorsIdentical: true },
    limitations: ['Local HTTPS JWKS fixture replaces external Auth0 network, with real JWT guard and signature verification.',
      'AI graph/provider startup is enabled with a placeholder Google key; no paid LLM generation/embedding requests are made.',
      'Optional Jira/Confluence/Cucumber integrations are disabled via configuration; their business flows are not exercised.',
      'Fresh-database checkpoint setup warnings, when present, are recorded; both restarts must initialize PostgreSQL checkpointers without fallback.'],
  };
  fs.writeFileSync(path.join(output, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`PASS: full startup, restart, real auth/storage/database checks and exact route/OpenAPI comparison. Evidence: ${output}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  for (const child of children) await stop(child);
  for (const pool of connections) await pool.end();
  if (admin) await admin.end();
  if (authServer) { authServer.closeAllConnections(); await new Promise((resolve) => authServer.close(resolve)); }
  for (const container of containers.reverse()) {
    try { docker('stop', container); } catch (error) { console.error(`Cleanup failed: ${container}: ${error.message}`); process.exitCode = 1; }
  }
  // Archives, private fixture keys, and build products live only in this task's temp directory.
  fs.rmSync(temporary, { recursive: true, force: true });
});
