#!/bin/sh
# Local operator helper: replay GitHub cumulative ingests from QA MinIO into localhost.
# Usage:
#   scripts/backfill-local-ingest-from-qa-minio.sh \
#     --run 142 --execution 322 --github-run 40486758948 --attempts 5
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
env_file="$root/backend/.env"
run_id=""
execution_id=""
github_run=""
attempts=5
api_key="${NV_QA_TESTSAURUS_KEY:-${TESTSAURUS_API_KEY:-}}"
api_base="http://localhost:3001/api/v1"
qa_endpoint="${QA_REPORTS_S3_ENDPOINT:-http://10.60.0.21:9900}"
qa_access="${QA_REPORTS_S3_ACCESS_KEY:-minio}"
qa_secret="${QA_REPORTS_S3_SECRET_KEY:-minio123}"
plan_key="${QA_REPORTS_PLAN_KEY:-run-plan}"

while [ $# -gt 0 ]; do
  case "$1" in
    --run) run_id="$2"; shift 2 ;;
    --execution) execution_id="$2"; shift 2 ;;
    --github-run) github_run="$2"; shift 2 ;;
    --attempts) attempts="$2"; shift 2 ;;
    --api-key) api_key="$2"; shift 2 ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
done

[ -f "$env_file" ] && . "$env_file" 2>/dev/null || true
[ -n "$api_key" ] || api_key="${NV_QA_TESTSAURUS_KEY:-}"

if [ -z "$run_id" ] || [ -z "$execution_id" ] || [ -z "$github_run" ] || [ -z "$api_key" ]; then
  echo "Need --run, --execution, --github-run, and API key (NV_QA_TESTSAURUS_KEY or --api-key)" >&2
  exit 1
fi

attempt_uuid="$(node -e "
require('dotenv').config({ path: '$env_file', quiet: true });
const { Client } = require('pg');
(async () => {
  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
  await c.connect();
  await c.query(\`UPDATE test_run_executions SET
    \"githubRunId\" = \$3,
    branch = 'feat/testsaurus-native-retry-e2e',
    commit = '1667c20cab3cffa99fe0d3b99eb9f47b0a93ee8d',
    \"githubWorkflowUrl\" = \$4,
    status = 'running',
    \"reportGithubAttempt\" = NULL,
    \"lastAcceptedGithubRunAttempt\" = NULL,
    \"finishedAt\" = NULL
   WHERE id = \$1 AND \"testRunId\" = \$2\`, [
    $execution_id, $run_id, '$github_run',
    'https://github.com/ninja-van/qa-cs---py/actions/runs/$github_run',
  ]);
  await c.query('UPDATE test_runs SET \"githubRunId\" = \$2, \"currentExecutionId\" = \$1 WHERE id = \$3', [$execution_id, '$github_run', $run_id]);
  const r = await c.query('SELECT \"reportAttemptId\"::text AS id FROM test_run_executions WHERE id = \$1', [$execution_id]);
  if (!r.rows[0]) throw new Error('execution not found');
  process.stdout.write(r.rows[0].id);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
")"

tmp_dir="/tmp/testsaurus-ingest-${github_run}"
mkdir -p "$tmp_dir"

attempt=1
while [ "$attempt" -le "$attempts" ]; do
  zip_path="$tmp_dir/attempt-${attempt}.zip"
  echo "Attempt ${attempt}/${attempts}: download from QA MinIO…"
  node -e "
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { createWriteStream } = require('fs');
const { pipeline } = require('stream/promises');
(async () => {
  const client = new S3Client({ endpoint: '$qa_endpoint', region: 'us-east-1', credentials: { accessKeyId: '$qa_access', secretAccessKey: '$qa_secret' }, forcePathStyle: true });
  const key = '${plan_key}/${github_run}/attempt-' + $attempt + '/nv_reports.zip';
  const res = await client.send(new GetObjectCommand({ Bucket: 'qa-reports', Key: key }));
  await pipeline(res.Body, createWriteStream('$zip_path'));
})().catch(e => { console.error(e.message); process.exit(1); });
"
  digest="$(shasum -a 256 "$zip_path" | awk '{print $1}')"
  echo "  $(wc -c < "$zip_path" | tr -d ' ') bytes, sha256=${digest:0:12}… ingest"
  # Multipart: runId must be in query string — guards run before multer parses the body.
  http_code="$(curl -s -o "$tmp_dir/response-${attempt}.json" -w '%{http_code}' \
    -X POST "${api_base}/runs/ingest?runId=${run_id}" \
    -H "X-API-Key: ${api_key}" \
    -H "X-Idempotency-Key: backfill-${github_run}-attempt-${attempt}-${digest:0:12}" \
    -F "runId=${run_id}" \
    -F "executionId=${execution_id}" \
    -F "executionAttemptId=${attempt_uuid}" \
    -F "githubRunId=${github_run}" \
    -F "githubRunAttempt=${attempt}" \
    -F "sourceDigest=${digest}" \
    -F "githubWorkflowUrl=https://github.com/ninja-van/qa-cs---py/actions/runs/${github_run}" \
    -F "branch=feat/testsaurus-native-retry-e2e" \
    -F "commitSha=1667c20cab3cffa99fe0d3b99eb9f47b0a93ee8d" \
    -F "file=@${zip_path};type=application/zip")"
  if [ "$http_code" != "201" ] && [ "$http_code" != "200" ]; then
    echo "Ingest failed HTTP ${http_code}:" >&2
    head -c 800 "$tmp_dir/response-${attempt}.json" >&2
    echo >&2
    exit 1
  fi
  echo "  ok"
  attempt=$((attempt + 1))
done

echo "Done. Open http://localhost:3000/projects/1/test-runs/${run_id}?executionId=${execution_id}"
