#!/usr/bin/env node
/**
 * Local-only POC simulation seed for project 5 (POC prefix).
 * Reads automation feature files from the POC checkout, seeds POC-1..POC-10,
 * saves DEMO-QAX with case assignments, exports YAML, and optionally creates
 * a subset automated test run. Never targets production hosts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';
import yaml from 'js-yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.join(__dirname, '..', '.env') });

const PROJECT_ID = 5;
const FOLDER_ID = 18;
const SUITE_ID = 5;
const PLAN_KEY = 'DEMO-QAX';
const POC_ROOT = process.env.POC_REPO_ROOT ?? '/tmp/qa-qax-automation-poc';
const OUTPUT_DIR = process.env.LOCAL_POC_OUTPUT_DIR ?? '/tmp/local-poc-simulation';

const FEATURE_FILES = [
  'tests/features/api/oc.feature',
  'tests/features/demo/demo_datatable.feature',
  'tests/features/web/sorting.feature',
];

const JOB_PLAN_TESTSAURUS_PLAN_KEY = 'NV_QA_TESTSAURUS_PLAN';

function assertLocalhostOnly() {
  const host = process.env.DB_HOST ?? '';
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`Refusing to run: DB_HOST must be localhost (got ${host})`);
  }
}

function parsePocScenarios(featurePath) {
  const text = fs.readFileSync(featurePath, 'utf8');
  const lines = text.split('\n');
  const scenarios = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const scenarioMatch = line.match(/^\s*(Scenario(?: Outline)?:)\s*(.+)\s*$/);
    if (!scenarioMatch) continue;
    const tags = [];
    let j = i - 1;
    while (j >= 0 && /^\s*@\S/.test(lines[j])) {
      tags.push(...lines[j].match(/@\S+/g) ?? []);
      j -= 1;
    }
    const pocTag = tags.find((tag) => /^@POC-\d+$/.test(tag));
    if (!pocTag) continue;
    const refId = pocTag.slice(1);
    const block = [line.trimEnd()];
    for (let k = i + 1; k < lines.length; k += 1) {
      const next = lines[k];
      if (/^\s*(Scenario(?: Outline)?:|@\S|Feature:|Background:)/.test(next) && k > i + 1) break;
      if (/^\s*(Scenario(?: Outline)?:|@\S)/.test(next) && k > i) break;
      block.push(next.replace(/\s+$/, ''));
      if (k + 1 < lines.length && /^\s*(Scenario(?: Outline)?:|@\S)/.test(lines[k + 1])) break;
    }
    scenarios.push({
      refId,
      title: scenarioMatch[2].trim(),
      content: block.join('\n').trimEnd(),
    });
  }
  return scenarios;
}

function loadAllScenarios() {
  const byRef = new Map();
  for (const rel of FEATURE_FILES) {
    const full = path.join(POC_ROOT, rel);
    if (!fs.existsSync(full)) throw new Error(`Missing feature file: ${full}`);
    for (const scenario of parsePocScenarios(full)) {
      if (byRef.has(scenario.refId)) {
        throw new Error(`Duplicate ${scenario.refId} in ${rel}`);
      }
      byRef.set(scenario.refId, scenario);
    }
  }
  const ordered = [];
  for (let n = 1; n <= 10; n += 1) {
    const refId = `POC-${n}`;
    const scenario = byRef.get(refId);
    if (!scenario) throw new Error(`Missing scenario ${refId} in POC features`);
    ordered.push(scenario);
  }
  return ordered;
}

function buildJobPlanDocument() {
  return {
    dialect: 'python',
    id: String(PROJECT_ID),
    name: PLAN_KEY,
    env: [
      { key: 'MYSQL_ENV', value: 'qa' },
      { key: 'MYSQL_PORT', value: '6333' },
      { key: 'MYSQL_HOST', value: '10.80.0.3' },
      { key: 'NV_QA_BUILD_NAME', value: 'qa' },
      { key: 'NV_QA_PROJECT_ID', value: String(PROJECT_ID) },
      { key: 'NV_QA_PARALLEL', value: '1' },
      { key: 'NV_QA_PRIORITY', value: 'P0 or P1' },
      { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
    ],
    branches: [
      {
        branchName: 'master',
        jobs: [
          {
            name: 'Order Create API',
            phase: 'P0',
            env: [
              { key: 'NV_QA_TEST_DATA', value: 'demo' },
              { key: 'NV_QA_TAGS', value: 'POC-1 or POC-2 or POC-3' },
              { key: 'NV_SYSTEM_ID', value: 'sg' },
            ],
          },
          {
            name: 'Sorting Operator V2',
            phase: 'P2',
            env: [
              { key: 'NV_QA_TEST_DATA', value: 'demo' },
              { key: 'NV_QA_TAGS', value: 'POC-7 or POC-8 or POC-9' },
              { key: 'NV_SYSTEM_ID', value: 'sg' },
              { key: 'NV_QA_AUTOMATION_MODE', value: 'web' },
            ],
          },
          {
            name: 'Demo and Datatable POC',
            phase: 'P2',
            env: [
              { key: 'NV_QA_TEST_DATA', value: 'demo' },
              { key: 'NV_QA_TAGS', value: 'POC-4 or POC-5 or POC-6 or POC-10' },
              { key: 'NV_SYSTEM_ID', value: 'sg' },
              { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
            ],
          },
        ],
      },
    ],
  };
}
function serializeJobPlanYaml(key, document) {
  const env = document.env.filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_PLAN_KEY);
  const payload = {
    id: /^\d+$/.test(document.id.trim()) ? Number(document.id.trim()) : document.id.trim(),
    name: key.trim(),
    env: [{ [JOB_PLAN_TESTSAURUS_PLAN_KEY]: '1' }, ...env.map((entry) => ({ [entry.key]: entry.value }))],
    branches: document.branches.map((branch) => ({
      branch_name: branch.branchName,
      job_configs: branch.jobs.map((job) => ({
        name: job.name,
        phase: job.phase.trim() || 'P2',
        env: job.env.map((entry) => ({ [entry.key]: entry.value })),
      })),
    })),
  };
  return yaml.dump(payload, { lineWidth: 120, noRefs: true, quotingType: '"', forceQuotes: false }).trimEnd();
}

async function seedCases(client, scenarios) {
  await client.query('BEGIN');
  await client.query('DELETE FROM test_cases WHERE "projectId" = $1', [PROJECT_ID]);
  const inserted = [];
  let sequence = 0;
  for (const scenario of scenarios) {
    sequence += 1;
    const { rows } = await client.query(
      `INSERT INTO test_cases ("refId", title, content, "folderId", "projectId", status, priority, "automationTestCoverage", "isEmbedded", sequence)
       VALUES ($1, $2, $3, $4, $5, 'active', 'medium', 'automated', false, $6)
       RETURNING id, "refId", title`,
      [scenario.refId, scenario.title, scenario.content, FOLDER_ID, PROJECT_ID, sequence],
    );
    inserted.push(rows[0]);
  }
  await client.query('UPDATE projects SET "nextRefNumber" = $1 WHERE id = $2', [10, PROJECT_ID]);
  await client.query('COMMIT');
  return inserted;
}

async function saveJobPlan(client) {
  const document = buildJobPlanDocument();
  const existing = await client.query(
    'SELECT id FROM project_job_plans WHERE "projectId" = $1 AND key = $2',
    [PROJECT_ID, PLAN_KEY],
  );
  if (existing.rows.length) {
    const planId = existing.rows[0].id;
    await client.query(
      'UPDATE project_job_plans SET document = $1, "updatedAt" = NOW() WHERE id = $2',
      [JSON.stringify(document), planId],
    );
    return { planId, document };
  }
  const { rows } = await client.query(
    `INSERT INTO project_job_plans ("projectId", key, document, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, NOW(), NOW())
     RETURNING id`,
    [PROJECT_ID, PLAN_KEY, JSON.stringify(document)],
  );
  return { planId: rows[0].id, document };
}

async function createSubsetTestRun(client, cases, planId) {
  const byRef = new Map(cases.map((row) => [row.refId, row]));
  const selected = ['POC-1', 'POC-7'].map((ref) => byRef.get(ref));
  const { rows } = await client.query(
    `INSERT INTO test_runs (name, description, status, "projectId", "testSuiteId", "executionMode", scope, branch, "createdAt", "updatedAt")
     VALUES ($1, $2, 'not_started', $3, $4, 'automated', 'subset', 'master', NOW(), NOW())
     RETURNING id`,
    ['Local POC simulation', 'POC-1 and POC-7 subset without GitHub dispatch', PROJECT_ID, SUITE_ID],
  );
  const testRunId = rows[0].id;
  await client.query(
    `INSERT INTO test_run_automation_configs ("testRunId", branch, version, "outlineSelections", "jobPlanId", "createdAt", "updatedAt")
     VALUES ($1, 'master', 1, '[]'::jsonb, $2, NOW(), NOW())`,
    [testRunId, planId],
  );
  for (const row of selected) {
    await client.query(
      'INSERT INTO test_run_configured_test_cases ("testRunId", "testCaseId", "createdAt") VALUES ($1, $2, NOW())',
      [testRunId, row.id],
    );
  }
  return testRunId;
}

async function main() {
  assertLocalhostOnly();
  const scenarios = loadAllScenarios();
  const client = new pg.Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  await client.connect();
  try {
    const cases = await seedCases(client, scenarios);
    const { planId, document } = await saveJobPlan(client);
    const yamlText = serializeJobPlanYaml(PLAN_KEY, document);
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const yamlPath = path.join(OUTPUT_DIR, `${PLAN_KEY}.yaml`);
    fs.writeFileSync(yamlPath, `${yamlText}\n`, 'utf8');
    const testRunId = await createSubsetTestRun(client, cases, planId);
    console.log(JSON.stringify({
      projectId: PROJECT_ID,
      cases: cases.map((row) => ({ id: row.id, refId: row.refId, title: row.title })),
      jobPlanId: planId,
      yamlPath,
      testRunId,
      yamlChecks: {
        marker: yamlText.includes(`${JOB_PLAN_TESTSAURUS_PLAN_KEY}: "1"`),
        projectId: yamlText.includes(`NV_QA_PROJECT_ID: '${PROJECT_ID}'`) || yamlText.includes(`NV_QA_PROJECT_ID: ${PROJECT_ID}`),
        orderCreateTags: yamlText.includes('POC-1 or POC-2 or POC-3'),
        sortingTags: yamlText.includes('POC-7 or POC-8 or POC-9'),
        datatableTags: yamlText.includes('POC-4 or POC-5 or POC-6 or POC-10'),
        p0Phase: yamlText.includes('phase: P0'),
      },
    }, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
