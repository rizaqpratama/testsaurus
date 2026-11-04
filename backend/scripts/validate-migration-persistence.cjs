// Runs opt-in PostgreSQL suites only against a newly created disposable container.
// A random loopback port is passed explicitly to every fixture; existing databases are never reused.
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const backend = path.resolve(__dirname, '..');
const repo = path.dirname(backend);
const name = `arch0204-persistence-${randomUUID()}`;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let container;
let child;
function cleanup() {
  if (child && child.exitCode === null) child.kill('SIGTERM');
  if (container) {
    try { docker('rm', '-f', container); } catch (error) { console.error(`Could not remove disposable container ${container}: ${error.message}`); }
    container = undefined;
  }
}
process.once('SIGINT', () => { cleanup(); process.exit(130); });
process.once('SIGTERM', () => { cleanup(); process.exit(143); });
function files(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? files(file) : /\.(persistence|postgres)\.spec\.ts$/.test(entry.name) ? [path.relative(backend, file)] : [];
  });
}
async function main() {
  try {
    // Production decorator metadata is emitted by TypeScript; Vitest's transformer
    // cannot infer union-backed column types. Contract tests load this clean build.
    execFileSync(process.execPath, [path.join(repo, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'], { cwd: backend, stdio: 'inherit' });
    container = docker('create', '--rm', '--name', name, '--label', 'testsaurus.validation=arch0204',
      '--tmpfs', '/var/lib/postgresql', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-e', 'POSTGRES_DB=dashboard_test',
      '-p', '127.0.0.1::5432',
      'pgvector/pgvector:0.8.2-pg18-trixie');
    docker('start', container);
    const port = docker('port', container, '5432').split(':').at(-1);
    const deadline = Date.now() + 30000;
    while (true) {
      try { docker('exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'); break; } catch (error) { if (Date.now() >= deadline) throw error; }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    for (const database of ['testsaurus_overview_test', 'measurement_test', 'health_test', 'trends_test', 'catalog_contract_test']) {
      docker('exec', container, 'createdb', '-h', '127.0.0.1', '-U', 'postgres', database);
    }
    const url = `postgresql://postgres@127.0.0.1:${port}/dashboard_test`;
    const env = { ...process.env, DASHBOARD_TEST_POSTGRES: '1', OVERVIEW_TEST_POSTGRES_PORT: port, MIGRATION_TEST_POSTGRES_PORT: port,
      MEASUREMENT_TEST_POSTGRES: '1', HEALTH_TEST_POSTGRES: '1', FAILURE_TRENDS_TEST_POSTGRES: '1',
      FILTER_PIE_TEST_POSTGRES: '1', REVIEW_TEST_POSTGRES: url, MIGRATION_TEST_DATABASE_URL: url,
      MIGRATION_CATALOG_DATABASE_URL: `postgresql://postgres@127.0.0.1:${port}/catalog_contract_test`, TEST_RUN_CLEANUP_DATABASE_URL: url };
    const suites = [...files(path.join(backend, 'src')), ...files(path.join(backend, 'test'))].sort();
    console.log(`Running ${suites.length} persistence suites against owned disposable container ${name}`);
    child = spawn(process.execPath, [path.join(repo, 'node_modules/vitest/vitest.mjs'), '--config', 'vitest.config.mts', 'run', '--fileParallelism=false', ...suites],
      { cwd: backend, env, stdio: 'inherit' });
    const [code] = await once(child, 'exit');
    process.exitCode = code ?? 1;
  } finally { cleanup(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
