#!/usr/bin/env node
/**
 * Manual ingestion harness for local repair-agent testing.
 *
 * Re-creates the CI → Testsaurus flow by hand:
 *   1. resolves the report, then creates a new build        POST /test-runs/:id/executions
 *   2. ingests results into that build                       POST /runs/ingest?runId=:id
 *      - from a GitHub Actions run (junit-xml artifact via gh CLI), or
 *      - from a local JUnit XML / reports .zip file
 *   3. queues the manual repair job for the build            POST /test-runs/:runId/automation-repairs
 *
 * The ingest pins executionId to the selected build. It deliberately omits
 * githubRunId to avoid associating a replay with an older build's CI run.
 * Upload, result inspection, and repair creation all use the same execution.
 *
 * Repair-agent evidence is gathered server-side during a complete (finalReport)
 * ingest — the execution gets repairReportsReadyAt when this succeeds.
 *
 * Usage:
 *   node scripts/manual-ingest.mjs --run 134 --ghRun https://github.com/OWNER/REPO/actions/runs/123
 *   node scripts/manual-ingest.mjs --run 134 --ghRun 123 --repo OWNER/REPO
 *   node scripts/manual-ingest.mjs --run 134 --file ./reports.zip --noRepairJob
 *   node scripts/manual-ingest.mjs --run 134 --status
 *
 * Auth: --token (bearer), --apiKey (X-API-Key), or TESTSAURUS_TOKEN /
 * TESTSAURUS_API_KEY env vars; --envFile loads them from a file
 * (default .env.manual-ingest when it exists). Bearer tokens expire; API keys
 * (created under /settings/api-keys with read_test_runs + write_test_runs + execute_test_runs
 * scopes for the run's project) are the better fit for repeated local use.
 */

import { readFile, writeFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, basename, extname } from 'node:path';
import { randomUUID } from 'node:crypto';

// ── CLI parsing ──────────────────────────────────────────────────────────────

const FLAGLESS = ['noNewBuild', 'noRepairJob', 'status', 'help'];

function normalizeKey(key) {
  return key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { (args._ ??= []).push(arg); continue; }
    const key = normalizeKey(arg.slice(2));
    const next = argv[i + 1];
    if (FLAGLESS.includes(key) || next === undefined || next.startsWith('--')) {
      args[key] = true;
      // A boolean flag given a value (e.g. an odd trailing argument) is kept
      // under `_` by the caller's error checks; nothing further to consume.
      continue;
    }
    args[key] = next;
    i += 1;
  }
  return args;
}

function parseGhRunRef(ref) {
  if (/^\d+$/.test(ref)) return { runId: ref, repo: null };
  const match = ref.match(/github\.com\/([\w.-]+)\/([\w.-]+)\/actions\/runs\/(\d+)/);
  if (!match) throw new Error(`Cannot parse GitHub run reference: ${ref}`);
  return { runId: match[3], repo: `${match[1]}/${match[2]}` };
}

async function loadEnvFile(path) {
  const raw = await readFile(path, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n#]*)"?\s*$/);
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].trim();
  }
}

function usage() {
  console.log(`Manual ingestion harness for local repair-agent testing.

Usage:
  node scripts/manual-ingest.mjs --run 134 --ghRun <URL|id> [--repo owner/name]
  node scripts/manual-ingest.mjs --run 134 --file <junit.xml|reports.zip>
  node scripts/manual-ingest.mjs --run 134 --status

Options:
  --run <id>              Test run id (required)
  --ghRun <URL|id>        GitHub Actions run; downloads its junit-xml artifact via gh CLI
  --repo <owner/name>     Repository, required when --ghRun is a bare id
  --ghArtifact <name>     Artifact name to download (default: junit-xml)
  --noAllure              Skip the allure-report artifact; ingest bare junit.xml (no attachments)
  --saveZip <path>        Save the composed reports zip for later reuse with --file
  --file <path>           Local JUnit XML or reports .zip instead of a GitHub run
  --noNewBuild            Ingest into the run's current build instead of creating a new one
  --noRepairJob           Skip queueing the manual repair job
  --sourceMode <mode>     latest_branch | execution_commit (default: project repair settings)
  --baseBranch <name>     Explicit base branch for the repair
  --idempotencyKey <k>    Ingest idempotency key (default: auto-generated)
  --status                Show the run's builds and repair jobs, change nothing
  --base <url>            Backend API base (default http://localhost:3001/api/v1)
  --frontend <url>        Frontend base for links (default http://localhost:3000)
  --token <jwt>           Bearer token (or TESTSAURUS_TOKEN)
  --apiKey <key>          X-API-Key header (or TESTSAURUS_API_KEY)
  --envFile <path>        Load env vars from a file (default .env.manual-ingest if present)

API keys require read_test_runs, write_test_runs, and execute_test_runs
for the run's project.`);
}

// ── API client ───────────────────────────────────────────────────────────────

class Api {
  constructor(base, headers) {
    this.base = base.replace(/\/$/, '');
    this.headers = headers;
  }

  async request(path, options = {}) {
    const response = await fetch(`${this.base}${path}`, {
      ...options,
      headers: { ...this.headers, ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload?.error?.message ?? payload?.message ?? `HTTP ${response.status}`;
      const detail = Array.isArray(message) ? `Invalid ingest payload — ${message.join('; ')}` : message;
      throw Object.assign(new Error(detail), { payload, status: response.status });
    }
    return payload?.data !== undefined ? payload.data : payload;
  }

  get(path) { return this.request(path); }
  postJson(path, body) { return this.request(path, { method: 'POST', body: JSON.stringify(body) }); }
}

// ── GitHub fetch (gh CLI) ────────────────────────────────────────────────────

function ghJson(ref) {
  try {
    return JSON.parse(execFileSync('gh', ['api', ref], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
  } catch (error) {
    throw new Error(`gh api ${ref} failed: ${error.message.trim()} (is gh installed and authenticated?)`);
  }
}

function ghDownloadArtifact(runId, repo, artifactName, dir) {
  execFileSync('gh', ['run', 'download', String(runId), '-R', repo, '--name', artifactName, '--dir', dir], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
}

// ── Allure single-file report extraction ─────────────────────────────────────
/**
 * The nv workflow uploads `allure-report` as one self-contained HTML that
 * embeds the whole report tree as base64 loader entries:
 *   d('data/attachments/<hash>.<ext>','<base64>')
 *   d('data/test-cases/<uid>.json','<base64>')
 * Testsaurus's zip ingest parses `*.xml` (JUnit) plus `*-result.json`
 * (allure results) and attaches per-step artifacts referenced by basename —
 * so we rebuild those two pieces into one reports zip.
 */

function extractAllureEntries(html) {
  // Coerce the Buffer to a string exactly once: re-converting on every exec()
  // would allocate megabytes per match and OOM the process.
  const htmlText = html.toString('utf8');
  const entries = [];
  const pattern = /d\('([^']+)','([A-Za-z0-9+/=]*)'\)/g;
  let match;
  while ((match = pattern.exec(htmlText)) !== null) {
    entries.push({ path: match[1], data: Buffer.from(match[2], 'base64') });
  }
  return entries;
}

function convertTestCasesToResults(entries) {
  const tests = entries.filter((e) => /^data\/test-cases\/.+\.json$/.test(e.path));
  const results = [];
  for (const entry of tests) {
    let report;
    try { report = JSON.parse(entry.data.toString('utf8')); } catch { continue; }
    const stage = report.testStage ?? {};
    results.push({
      name: report.name,
      status: report.status,
      statusDetails: stage.statusDetails ?? report.statusDetails ?? undefined,
      steps: stage.steps ?? report.steps ?? [],
      attachments: stage.attachments ?? report.attachments ?? [],
      labels: report.labels ?? [],
      parameters: report.parameters ?? [],
      links: report.links ?? undefined,
      description: report.description ?? undefined,
      uuid: report.uuid,
    });
  }
  return results.filter((result) => typeof result.name === 'string' && result.name.trim());
}

// Minimal STORE-method zip writer (no dependencies, no compression).
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function buildZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);       // version needed
    local.writeUInt16LE(0x0800, 6);   // flags: utf-8 names
    local.writeUInt16LE(0, 8);        // store
    local.writeUInt32LE(Math.floor(Date.now() / 60000) & 0xffff, 10); // time
    local.writeUInt32LE(0, 14);       // date 0 is fine for unzip tools
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBytes, data);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(0, 10);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralDir = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralDir, eocd]);
}

async function composeReportsZip(junitXml, allureIndexHtml) {
  const entries = extractAllureEntries(allureIndexHtml);
  if (!entries.length) throw new Error('No embedded data found in the allure report HTML');
  const results = convertTestCasesToResults(entries);
  const attachmentEntries = entries
    .filter((entry) => /^data\/attachments\/.+/.test(entry.path))
    .map((entry) => ({ name: entry.path, data: entry.data }));
  console.log(`Allure report: ${results.length} test result JSONs, ${attachmentEntries.length} attachment files`);
  const zipEntries = [
    { name: 'junit.xml', data: junitXml },
    ...results.map((result, index) => ({
      name: `${(result.uuid ?? `case-${index}`)}-result.json`,
      data: Buffer.from(JSON.stringify(result), 'utf8'),
    })),
    ...attachmentEntries,
  ];
  return buildZip(zipEntries);
}

async function resolveSource(args) {
  if (args.ghRun) {
    const { runId, repo: repoFromUrl } = parseGhRunRef(args.ghRun);
    const repo = args.repo || repoFromUrl;
    if (!repo) throw new Error('A bare --ghRun id needs --repo owner/name (or pass the full run URL)');
    const run = ghJson(`repos/${repo}/actions/runs/${runId}`);
    if (run.status !== 'completed') throw new Error(`GitHub run ${runId} is still ${run.status}`);

    const dir = await mkdtemp(join(tmpdir(), 'testsaurus-ingest-'));
    try {
      // JUnit artifact is the status authority.
      const junitArtifacts = (ghJson(`repos/${repo}/actions/runs/${runId}/artifacts`).artifacts ?? []);
      const grab = async (name) => {
        const target = junitArtifacts.find((a) => a.name === name);
        if (!target) return null;
        ghDownloadArtifact(runId, repo, name, dir);
        return true;
      };
      const junitArtifact = args.ghArtifact && args.ghArtifact !== 'junit-xml' ? args.ghArtifact : 'junit-xml';
      await grab(junitArtifact);
      const listFiles = async () => (await readdir(dir, { recursive: true })).filter((f) => /^\w/.test(f));
      const xmlFile = (await listFiles()).find((f) => extname(f) === '.xml');
      if (!xmlFile) throw new Error(`Artifact "${junitArtifact}" did not produce a .xml report (available: ${junitArtifacts.map((a) => a.name).join(', ') || 'none'})`);
      const junitXml = await readFile(join(dir, xmlFile));

      // Allure single-file HTML carries the attachments; compose a reports zip
      // so the ingest attaches evidence. junit.xml alone cannot.
      let source;
      const allureIndex = args.noAllure
        ? null
        : (await grab('allure-report'), (await listFiles()).find((f) => extname(f) === '.html'));
      if (allureIndex) {
        const indexHtml = await readFile(join(dir, allureIndex));
        source = {
          fileName: 'reports.zip',
          buffer: await composeReportsZip(junitXml, indexHtml),
          metadata: {},
        };
      } else {
        if (!args.noAllure) console.error('Note: no allure-report artifact or no .html inside it — ingesting the bare JUnit XML (no attachments)');
        source = { fileName: basename(xmlFile), buffer: junitXml, metadata: {} };
      }

      if (args.saveZip && source.fileName === 'reports.zip') {
        await writeFile(args.saveZip, source.buffer);
        console.log(`Composed reports zip saved: ${args.saveZip}`);
      }

      return {
        fileName: source.fileName,
        buffer: source.buffer,
        metadata: { branch: run.head_branch, commitSha: run.head_sha, githubWorkflowUrl: run.html_url, conclusion: run.conclusion },
        cleanup: () => rm(dir, { recursive: true, force: true }),
      };
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw error;
    }
  }
  if (args.file) {
    const buffer = await readFile(args.file);
    return { fileName: basename(args.file), buffer, metadata: {}, cleanup: () => {} };
  }
  throw new Error('Provide --ghRun <URL|id> or --file <path>');
}

// ── Formatting helpers ───────────────────────────────────────────────────────

const counts = (items) => (items ?? []).reduce((acc, item) => {
  const key = item.executionStatus ?? 'unknown';
  return { ...acc, [key]: (acc[key] ?? 0) + 1 };
}, {});

const fmtCounts = (c) => Object.entries(c).map(([k, v]) => `${k}:${v}`).join(' ') || 'none';

async function printStatus(api, runId) {
  const executions = await api.get(`/test-runs/${runId}/executions`);
  const jobs = await api.get(`/test-runs/${runId}/automation-repairs`);
  const rows = (payload) => (Array.isArray(payload) ? payload : payload?.data ?? []);
  console.log('\nBuilds:');
  for (const e of rows(executions).sort((a, b) => (a.executionIndex ?? 0) - (b.executionIndex ?? 0))) {
    console.log(`  #${e.executionIndex}  id=${e.id}  ${e.status.padEnd(10)} ghRun=${e.githubRunId ?? '—'} → ${e.githubWorkflowUrl ?? '—'}`);
  }
  console.log('Repair jobs:');
  const jobRows = rows(jobs);
  if (jobRows.length) {
    for (const j of jobRows.sort((a, b) => a.id - b.id)) {
      console.log(`  #${j.id}  ${j.status.padEnd(12)} exec=${j.executionId}  attempts=${j.attemptCount}  pub=${j.publicationStatus}${j.pullRequestUrl ? `\n         PR: ${j.pullRequestUrl}` : ''}`);
    }
  } else console.log('  none');
}

// ── Main flow ────────────────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const envFile = args.envFile ?? '.env.manual-ingest';
  try { await loadEnvFile(envFile); } catch { /* optional */ }

  if (args.help) { usage(); return; }

  const runId = Number(args.run);
  if (!Number.isSafeInteger(runId) || runId <= 0) { usage(); process.exitCode = 2; return; }

  const headers = {};
  if (args.apiKey ?? process.env.TESTSAURUS_API_KEY) headers['X-API-Key'] = args.apiKey ?? process.env.TESTSAURUS_API_KEY;
  else if (args.token ?? process.env.TESTSAURUS_TOKEN) headers.Authorization = `Bearer ${args.token ?? process.env.TESTSAURUS_TOKEN}`;
  else {
    console.error('No credentials: pass --token/--apiKey, set TESTSAURUS_TOKEN/TESTSAURUS_API_KEY, or add them to .env.manual-ingest');
    process.exitCode = 2;
    return;
  }

  const api = new Api(args.base ?? 'http://localhost:3001/api/v1', headers);
  const frontend = (args.frontend ?? 'http://localhost:3000').replace(/\/$/, '');

  if (args.status) { await printStatus(api, runId); return; }

  // Resolve local inputs / download artifacts before creating any build.
  const source = await resolveSource(args);
  try {
    // 1. Select once. The creation response identifies THIS request's build,
    // even if another actor has already advanced the run's current execution.
    let run = await api.get(`/test-runs/${runId}`);
    if (!args.noNewBuild) run = await api.postJson(`/test-runs/${runId}/executions`, {});
    const execution = run.currentExecution;
    if (!execution) throw new Error(`Run #${runId} has no executions; create one without --noNewBuild`);
    const buildLabel = `#${execution.executionIndex}`;
    console.log(`Target build ${buildLabel} (id ${execution.id}, pre-ingest status: ${execution.status})`);

    // 2. Pin ingest to the captured execution instead of the mutable current one.
    const idempotencyKey = args.idempotencyKey ?? `manual-b${execution.executionIndex}-${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
    const form = new FormData();
    form.append('runId', String(runId));
    form.append('executionId', String(execution.id));
    form.append('idempotencyKey', idempotencyKey);
    if (source.metadata.githubWorkflowUrl) form.append('githubWorkflowUrl', source.metadata.githubWorkflowUrl);
    if (source.metadata.branch) form.append('branch', source.metadata.branch);
    if (source.metadata.commitSha) form.append('commitSha', source.metadata.commitSha);
    form.append('file', new Blob([source.buffer]), source.fileName);

    console.log(`Ingesting ${source.fileName} (key: ${idempotencyKey})…`);
    await api.request(`/runs/ingest?runId=${runId}`, { method: 'POST', body: form });

    // 3. Inspect the pinned build, regardless of changes to the run's current one.
    const detail = await api.get(`/test-runs/${runId}/executions/${execution.id}`);
    const tally = counts(detail.items);
    console.log(`\nIngested into build ${buildLabel} (id ${detail.id})`);
    console.log(`  status: ${detail.status}   results: ${fmtCounts(tally)}`);
    console.log(`  repairReportsReadyAt: ${detail.repairReportsReadyAt ?? '—'}`);
    console.log(`  UI: ${frontend}/projects/${run.projectId}/test-runs/${runId}?build=${detail.executionIndex}`);

    if (args.noRepairJob) return;
    const failureCount = (tally.failed ?? 0) + (tally.error ?? 0);
    if (failureCount === 0) {
      console.log('No failures on this build — skipping the repair job.');
      return;
    }

    // 4. Manual repair job (idempotent per execution; defaults to the project's
    //    repair settings for sourceMode/baseBranch).
    const job = await api.postJson(`/test-runs/${runId}/automation-repairs`, {
      ...(args.sourceMode ? { sourceMode: args.sourceMode } : {}),
      ...(args.baseBranch ? { baseBranch: args.baseBranch } : {}),
      executionId: execution.id,
    });
    console.log(`\nRepair job #${job.id}: ${job.status} (attempt ${job.attemptCount})`);
    console.log(`  repo: ${job.repositoryOwner}/${job.repositoryName}  mode: ${job.sourceMode ?? 'settings default'}  base: ${job.sourceBranch ?? '—'}`);
    console.log(`  UI: ${frontend}/projects/${run.projectId}/test-runs/${runId}#${job.id}`);
  } finally {
    await source.cleanup?.();
  }
}

await main().catch((error) => {
  console.error(`\n✗ ${error.message}`);
  if (error.status) console.error(`  API responded with HTTP ${error.status}`);
  process.exitCode = 1;
});
