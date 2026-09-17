#!/usr/bin/env node
/**
 * POST local JUnit XML to Testsaurus ingest with title mapping for pytest-bdd names.
 *
 * Usage:
 *   TESTSAURUS_API_KEY=tstsk_live_... node backend/scripts/ingest-local-junit.mjs \
 *     --run-id 4 \
 *     --junit /path/to/nv_reports/junit/junit.xml
 *
 * Optional:
 *   --base-url http://localhost:3001/api/v1
 *   --idempotency-key local-replay-1
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { XMLParser } from 'fast-xml-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { baseUrl: process.env.TESTSAURUS_URL ?? 'http://localhost:3001/api/v1' };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--run-id') args.runId = Number(argv[++i]);
    else if (arg === '--junit') args.junit = argv[++i];
    else if (arg === '--base-url') args.baseUrl = argv[++i].replace(/\/$/, '');
    else if (arg === '--idempotency-key') args.idempotencyKey = argv[++i];
    else throw new Error(`Unknown arg: ${arg}`);
  }
  if (!args.runId || !args.junit) {
    throw new Error('Required: --run-id and --junit');
  }
  args.apiKey = process.env.TESTSAURUS_API_KEY ?? process.env.BACKEND_API_KEY;
  if (!args.apiKey) {
    throw new Error('Set TESTSAURUS_API_KEY (Settings → API keys, needs EXECUTE_TEST_RUNS on the run project)');
  }
  args.idempotencyKey ??= `local-junit-${args.runId}-${Date.now()}`;
  return args;
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/** Map pytest function name to Testsaurus scenario title (case-insensitive match). */
function pytestNameToTitle(name) {
  if (!name.startsWith('test_')) return name;
  const body = name.slice(5).replace(/_/g, ' ');
  return body.charAt(0).toUpperCase() + body.slice(1);
}

function parseJunit(filePath) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    textNodeName: '#text',
    trimValues: true,
    parseTagValue: false,
  });
  const parsed = parser.parse(fs.readFileSync(filePath, 'utf8'));
  const suiteRoots = [
    ...asArray(parsed.testsuites?.testsuite),
    ...asArray(parsed.testsuite),
  ];
  const results = [];
  for (const suite of suiteRoots) {
    for (const testcase of asArray(suite?.testcase)) {
      const name = typeof testcase.name === 'string' ? testcase.name.trim() : '';
      if (!name) continue;
      let status = 'passed';
      if (testcase.error !== undefined) status = 'error';
      else if (testcase.failure !== undefined) status = 'failed';
      else if (testcase.skipped !== undefined) status = 'skipped';
      const durationMs = testcase.time != null ? Math.round(Number(testcase.time) * 1000) : undefined;
      results.push({
        title: pytestNameToTitle(name),
        status,
        durationMs: Number.isFinite(durationMs) ? durationMs : undefined,
      });
    }
  }
  return results;
}

async function main() {
  const args = parseArgs(process.argv);
  const junitPath = path.resolve(args.junit);
  const results = parseJunit(junitPath);
  if (!results.length) {
    throw new Error(`No testcases found in ${junitPath}`);
  }

  const payload = {
    runId: args.runId,
    idempotencyKey: args.idempotencyKey,
    githubRunId: 'local-replay',
    branch: 'testsaurus-local',
    results,
  };

  const url = `${args.baseUrl}/runs/ingest`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': args.apiKey,
      'x-idempotency-key': args.idempotencyKey,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`Ingest failed (${res.status}):`, text);
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  const run = data?.data ?? data;
  console.log('Ingest OK');
  console.log(`Run #${args.runId} status: ${run?.status ?? '(see response)'}`);
  console.log(`Results ingested: ${results.length} (${results.filter((r) => r.status === 'passed').length} passed, ${results.filter((r) => r.status === 'failed').length} failed)`);
  console.log(`Idempotency key: ${args.idempotencyKey}`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
