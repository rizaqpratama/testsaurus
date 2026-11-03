#!/bin/sh
# Download nv_reports.zip from QA MinIO (or use a local zip), generate Allure HTML, serve on localhost.
# Example:
#   scripts/serve-local-nv-reports-allure.sh --github-run 40486758948 --attempt 5 --port 59778
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
github_run=""
attempt=5
port=59778
zip_path=""
qa_endpoint="${QA_REPORTS_S3_ENDPOINT:-http://10.60.0.21:9900}"
qa_access="${QA_REPORTS_S3_ACCESS_KEY:-minio}"
qa_secret="${QA_REPORTS_S3_SECRET_KEY:-minio123}"
plan_key="${QA_REPORTS_PLAN_KEY:-run-plan}"

while [ $# -gt 0 ]; do
  case "$1" in
    --github-run) github_run="$2"; shift 2 ;;
    --attempt) attempt="$2"; shift 2 ;;
    --port) port="$2"; shift 2 ;;
    --zip) zip_path="$2"; shift 2 ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
done

if [ -z "$zip_path" ]; then
  [ -n "$github_run" ] || { echo "Need --github-run or --zip" >&2; exit 1; }
  work_dir="$root/work/allure-${github_run}-attempt${attempt}"
  mkdir -p "$work_dir"
  zip_path="$work_dir/nv_reports.zip"
  if [ ! -f "$zip_path" ]; then
    echo "Downloading qa-reports/${plan_key}/${github_run}/attempt-${attempt}/nv_reports.zip …"
    node -e "
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { createWriteStream } = require('fs');
const { pipeline } = require('stream/promises');
(async () => {
  const client = new S3Client({ endpoint: '$qa_endpoint', region: 'us-east-1', credentials: { accessKeyId: '$qa_access', secretAccessKey: '$qa_secret' }, forcePathStyle: true });
  const key = '${plan_key}/${github_run}/attempt-${attempt}/nv_reports.zip';
  const res = await client.send(new GetObjectCommand({ Bucket: 'qa-reports', Key: key }));
  await pipeline(res.Body, createWriteStream('$zip_path'));
})().catch(e => { console.error(e.message); process.exit(1); });
"
  fi
else
  work_dir="$root/work/allure-local-$(basename "$zip_path" .zip)"
  mkdir -p "$work_dir"
fi

extract_dir="$work_dir/extracted"
report_dir="$work_dir/allure-report"
results_dir="$extract_dir/nv_reports/allure_results"
mkdir -p "$extract_dir"
unzip -q -o "$zip_path" -d "$extract_dir"
[ -d "$results_dir" ] || { echo "Missing $results_dir in zip" >&2; exit 1; }

allure generate "$results_dir" -o "$report_dir" --clean
pid_file="$work_dir/allure-server.pid"
if [ -f "$pid_file" ] && kill -0 "$(cat "$pid_file")" 2>/dev/null; then
  echo "Stopping previous server (pid $(cat "$pid_file"))…"
  kill "$(cat "$pid_file")" 2>/dev/null || true
fi

python3 -m http.server "$port" --bind 127.0.0.1 --directory "$report_dir" &
echo $! > "$pid_file"
echo "Allure report: http://127.0.0.1:${port}/"
echo "Source zip: $zip_path"
echo "Results: $results_dir ($(find "$results_dir" -name '*-result.json' | wc -l | tr -d ' ') scenarios)"
echo "PID $(cat "$pid_file") (stop: kill \$(cat $pid_file))"
