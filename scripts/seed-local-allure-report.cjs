#!/usr/bin/env node
'use strict';

const { createHash } = require('crypto');
const { mkdtempSync, createReadStream, createWriteStream, rmSync } = require('fs');
const { tmpdir } = require('os');
const path = require('path');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
const { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { Client } = require('pg');

const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, 'backend/.env'), quiet: true });

const QA_BUCKET = 'qa-reports';

function usage() {
  console.log(`Usage: scripts/seed-local-allure-report.sh --run <id> (--build <n> | --execution <id> | --github-run <id>)

Copies the build's retained Allure zip from QA MinIO into local object storage
and queues native report generation. Idempotent: a ready report is left as-is
unless --force is set.

Options:
  --run <id>            Test run id
  --build <n>           Build number (executionIndex)
  --execution <id>      test_run_executions.id, instead of --build
  --github-run <id>     GitHub Actions run id, instead of --build
  --force               Queue again even when the report is already ready
  --wait <seconds>      Wait for the worker (default 180)
  --no-wait             Copy and queue, then exit
  --qa-endpoint <url>   QA MinIO (default QA_REPORTS_S3_ENDPOINT or http://10.60.0.21:9900)
`);
}

function parseArgs(argv) {
  const opts = { waitSeconds: 180, force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${arg}`);
      }
      i += 1;
      return value;
    };
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--run':
        opts.runId = Number(next());
        break;
      case '--build':
        opts.build = Number(next());
        break;
      case '--execution':
        opts.executionId = Number(next());
        break;
      case '--github-run':
        opts.githubRunId = next();
        break;
      case '--force':
        opts.force = true;
        break;
      case '--no-wait':
        opts.waitSeconds = 0;
        break;
      case '--wait':
        opts.waitSeconds = Number(next());
        break;
      case '--qa-endpoint':
        opts.qaEndpoint = next();
        break;
      default:
        throw new Error(`Unknown arg: ${arg}`);
    }
  }
  return opts;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in backend/.env`);
  return value;
}

function localBucketForKey(key) {
  if (key.startsWith('test-runs/')) return requireEnv('S3_BUCKET');
  return QA_BUCKET;
}

function s3Client(endpoint, accessKeyId, secretAccessKey) {
  return new S3Client({
    endpoint,
    region: process.env.S3_REGION || 'us-east-1',
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  });
}

async function headObject(client, bucket, key) {
  try {
    return await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    const status = error?.$metadata?.httpStatusCode;
    if (error?.name === 'NotFound' || error?.name === 'NoSuchKey' || status === 404) return null;
    throw error;
  }
}

async function downloadToFile(client, bucket, key, filePath) {
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const hash = createHash('sha256');
  const hasher = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  await pipeline(response.Body, hasher, createWriteStream(filePath));
  return { digest: hash.digest('hex'), bytes: response.ContentLength ?? null };
}

async function uploadFile(client, bucket, key, filePath) {
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: createReadStream(filePath),
    ContentType: 'application/zip',
  }));
}

function digestPreview(digest) {
  return `${digest.slice(0, 12)}…`;
}

async function resolveExecution(db, opts) {
  const params = [];
  const where = [];
  if (opts.runId) {
    params.push(opts.runId);
    where.push(`e."testRunId" = $${params.length}`);
  }
  if (opts.executionId) {
    params.push(opts.executionId);
    where.push(`e.id = $${params.length}`);
  }
  if (opts.build != null) {
    params.push(opts.build);
    where.push(`e."executionIndex" = $${params.length}`);
  }
  if (opts.githubRunId) {
    params.push(opts.githubRunId);
    where.push(`e."githubRunId" = $${params.length}`);
  }
  if (!opts.runId) throw new Error('--run is required');
  if (opts.build == null && !opts.executionId && !opts.githubRunId) {
    throw new Error('Pass --build, --execution, or --github-run');
  }

  const result = await db.query(
    `SELECT e.id, e."testRunId" AS "testRunId", e."executionIndex" AS "executionIndex",
            e."githubRunId" AS "githubRunId", e."acceptedIngestId" AS "acceptedIngestId",
            r."projectId" AS "projectId"
     FROM test_run_executions e
     JOIN test_runs r ON r.id = e."testRunId"
     WHERE ${where.join(' AND ')}
     ORDER BY e."executionIndex"`,
    params,
  );
  if (result.rows.length === 0) throw new Error('No matching build found');
  if (result.rows.length > 1) {
    const list = result.rows.map((row) => `build ${row.executionIndex} (execution ${row.id}, github ${row.githubRunId})`).join('\n  ');
    throw new Error(`More than one build matched. Pass --build:\n  ${list}`);
  }
  return result.rows[0];
}

async function resolveIngest(db, execution) {
  if (execution.acceptedIngestId) {
    const accepted = await db.query(
      `SELECT id, "githubRunAttempt" AS "githubRunAttempt", "sourceDigest" AS "sourceDigest",
              "rawArtifactKey" AS "rawArtifactKey"
       FROM test_run_ingests
       WHERE id = $1 AND "testRunExecutionId" = $2
         AND "rawArtifactKey" IS NOT NULL AND "sourceDigest" IS NOT NULL`,
      [execution.acceptedIngestId, execution.id],
    );
    if (accepted.rows[0]) return accepted.rows[0];
  }
  const latest = await db.query(
    `SELECT id, "githubRunAttempt" AS "githubRunAttempt", "sourceDigest" AS "sourceDigest",
            "rawArtifactKey" AS "rawArtifactKey"
     FROM test_run_ingests
     WHERE "testRunExecutionId" = $1
       AND "rawArtifactKey" IS NOT NULL AND "sourceDigest" IS NOT NULL
     ORDER BY id DESC
     LIMIT 1`,
    [execution.id],
  );
  if (!latest.rows[0]) {
    throw new Error(`Build ${execution.executionIndex} has no retained Allure zip on its ingests`);
  }
  return latest.rows[0];
}

async function ensureLocalZip(local, qa, ingest) {
  const key = ingest.rawArtifactKey;
  const bucket = localBucketForKey(key);
  const tempDir = mkdtempSync(path.join(tmpdir(), 'testsaurus-allure-'));
  const filePath = path.join(tempDir, 'nv_reports.zip');
  try {
    const localHead = await headObject(local, bucket, key);
    if (localHead) {
      const localFile = await downloadToFile(local, bucket, key, filePath);
      if (localFile.digest === ingest.sourceDigest) {
        console.log(`Local object already matches ingest ${ingest.id} (${digestPreview(localFile.digest)})`);
        return { bucket, key };
      }
      console.log(`Local object digest ${digestPreview(localFile.digest)} does not match ingest ${digestPreview(ingest.sourceDigest)}; replacing it`);
    } else {
      console.log(`Local object missing: ${bucket}/${key}`);
    }

    console.log(`Downloading ${key} from QA MinIO…`);
    const remote = await downloadToFile(qa, QA_BUCKET, key, filePath);
    if (remote.digest !== ingest.sourceDigest) {
      throw new Error(`QA object digest ${remote.digest} does not match ingest ${ingest.sourceDigest}`);
    }
    await uploadFile(local, bucket, key, filePath);
    const uploaded = await headObject(local, bucket, key);
    console.log(`Uploaded ${uploaded?.ContentLength ?? remote.bytes ?? '?'} bytes to ${bucket}/${key} (${digestPreview(remote.digest)})`);
    return { bucket, key };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

async function latestGeneration(db, executionId) {
  const result = await db.query(
    `SELECT id, revision, status, "errorSummary" AS "errorSummary"
     FROM test_run_report_generations
     WHERE "testRunExecutionId" = $1
     ORDER BY revision DESC
     LIMIT 1`,
    [executionId],
  );
  return result.rows[0] ?? null;
}

async function upsertSource(db, execution, ingest) {
  const result = await db.query(
    `INSERT INTO test_run_report_sources
       ("testRunExecutionId", "testRunIngestId", "sourceDigest", "githubRunAttempt", "storageKey")
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ("testRunExecutionId", "sourceDigest")
     DO UPDATE SET
       "testRunIngestId" = EXCLUDED."testRunIngestId",
       "githubRunAttempt" = EXCLUDED."githubRunAttempt",
       "storageKey" = EXCLUDED."storageKey"
     RETURNING id`,
    [execution.id, ingest.id, ingest.sourceDigest, ingest.githubRunAttempt, ingest.rawArtifactKey],
  );
  return result.rows[0].id;
}

async function queueGeneration(db, execution, sourceId) {
  await db.query('BEGIN');
  try {
    await db.query(
      `UPDATE test_run_report_generations
       SET status = 'superseded', "claimToken" = NULL, "updatedAt" = now()
       WHERE "testRunExecutionId" = $1 AND status IN ('queued', 'processing', 'ready', 'failed')`,
      [execution.id],
    );
    const inserted = await db.query(
      `INSERT INTO test_run_report_generations
         ("testRunExecutionId", "sourceId", revision, status, "attemptCount")
       VALUES (
         $1,
         $2,
         COALESCE((SELECT MAX(revision) FROM test_run_report_generations WHERE "testRunExecutionId" = $1), 0) + 1,
         'queued',
         0
       )
       RETURNING id, revision`,
      [execution.id, sourceId],
    );
    await db.query('COMMIT');
    return inserted.rows[0];
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function generationSnapshot(db, generationId) {
  const result = await db.query(
    `SELECT g.status, g."errorSummary" AS "errorSummary",
            (SELECT count(*)::int FROM test_run_report_scenarios s
              WHERE s."generationId" = g.id AND s."isLatestAttempt") AS latest,
            (SELECT count(*)::int FROM test_run_report_attachments a
              WHERE a."generationId" = g.id) AS attachments
     FROM test_run_report_generations g
     WHERE g.id = $1`,
    [generationId],
  );
  const outcomes = await db.query(
    `SELECT "originalStatus" AS outcome, count(*)::int AS n
     FROM test_run_report_scenarios
     WHERE "generationId" = $1 AND "isLatestAttempt"
     GROUP BY 1
     ORDER BY 1`,
    [generationId],
  );
  return { ...result.rows[0], outcomes: outcomes.rows };
}

function reportUrl(execution) {
  const frontend = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  return `${frontend}/projects/${execution.projectId}/test-runs/${execution.testRunId}/reports?build=${execution.executionIndex}`;
}

function printReady(snapshot, url) {
  const outcomes = snapshot.outcomes.map((row) => `${row.outcome} ${row.n}`).join(', ') || 'none';
  console.log(`Ready: ${snapshot.latest} latest scenarios (${outcomes}), ${snapshot.attachments} attachments`);
  console.log(url);
}

async function waitForGeneration(db, generationId, waitSeconds, url) {
  if (waitSeconds <= 0) {
    console.log('Queued. Start the backend if it is not running, then open:');
    console.log(url);
    return;
  }
  const started = Date.now();
  const deadline = started + waitSeconds * 1000;
  let warned = false;
  while (Date.now() < deadline) {
    const snapshot = await generationSnapshot(db, generationId);
    if (snapshot.status === 'ready') {
      printReady(snapshot, url);
      return;
    }
    if (snapshot.status === 'failed' || snapshot.status === 'unavailable') {
      throw new Error(`Generation ${snapshot.status}: ${snapshot.errorSummary || 'no diagnostic'}`);
    }
    if (!warned && snapshot.status === 'queued' && Date.now() - started > 15000) {
      console.log('Still queued. The backend report worker claims jobs about every 1.5s — is `npm run dev` running?');
      warned = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Timed out after ${waitSeconds}s waiting for generation ${generationId}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    usage();
    return;
  }

  const local = s3Client(requireEnv('S3_ENDPOINT'), requireEnv('S3_ACCESS_KEY'), requireEnv('S3_SECRET_KEY'));
  const qa = s3Client(
    opts.qaEndpoint || process.env.QA_REPORTS_S3_ENDPOINT || 'http://10.60.0.21:9900',
    process.env.QA_REPORTS_S3_ACCESS_KEY || 'minio',
    process.env.QA_REPORTS_S3_SECRET_KEY || 'minio123',
  );
  const db = new Client({
    host: requireEnv('DB_HOST'),
    port: Number(requireEnv('DB_PORT')),
    user: requireEnv('DB_USERNAME'),
    password: requireEnv('DB_PASSWORD'),
    database: requireEnv('DB_NAME'),
  });
  await db.connect();
  try {
    const execution = await resolveExecution(db, opts);
    const ingest = await resolveIngest(db, execution);
    console.log(`Run ${execution.testRunId} build ${execution.executionIndex} (execution ${execution.id}, github ${execution.githubRunId})`);
    console.log(`Ingest ${ingest.id} attempt ${ingest.githubRunAttempt ?? '?'} key ${ingest.rawArtifactKey}`);

    await ensureLocalZip(local, qa, ingest);

    const current = await latestGeneration(db, execution.id);
    const url = reportUrl(execution);
    if (current && (current.status === 'queued' || current.status === 'processing')) {
      console.log(`Generation ${current.id} revision ${current.revision} is ${current.status}`);
      await waitForGeneration(db, current.id, opts.waitSeconds, url);
      return;
    }
    if (current?.status === 'ready' && !opts.force) {
      const snapshot = await generationSnapshot(db, current.id);
      console.log(`Generation ${current.id} revision ${current.revision} is already ready`);
      printReady(snapshot, url);
      return;
    }

    const sourceId = await upsertSource(db, execution, ingest);
    const queued = await queueGeneration(db, execution, sourceId);
    console.log(`Queued generation ${queued.id} revision ${queued.revision}`);
    await waitForGeneration(db, queued.id, opts.waitSeconds, url);
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
