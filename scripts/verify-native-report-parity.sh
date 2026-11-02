#!/bin/sh
# Verify run 142 / build 4 parity: parser totals on nv_reports.zip and optional live API overview.
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
zip_path=""
api_key="${TESTSAURUS_API_KEY:-${NV_QA_TESTSAURUS_KEY:-}}"
api_base="${TESTSAURUS_API_BASE:-http://localhost:3001/api/v1}"

while [ $# -gt 0 ]; do
  case "$1" in
    --zip) zip_path="$2"; shift 2 ;;
    --api-key) api_key="$2"; shift 2 ;;
    --api-base) api_base="$2"; shift 2 ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
done

if [ -z "$zip_path" ]; then
  default="$root/work/allure-40486758948-attempt5/nv_reports.zip"
  if [ -f "$default" ]; then
    zip_path="$default"
    echo "Using default zip: $zip_path"
  else
    echo "Need --zip (canonical: GitHub 40486758948 attempt 5 nv_reports.zip)" >&2
    exit 1
  fi
fi

if [ ! -f "$zip_path" ]; then
  echo "Zip not found: $zip_path" >&2
  exit 1
fi

echo "Parser parity (vitest)…"
(cd "$root/backend" && REPORT_PARITY_ZIP="$(cd "$(dirname "$zip_path")" && pwd)/$(basename "$zip_path")" npm run test -- src/test-run-reports/report-parity.fixture.spec.ts)

if [ -n "$api_key" ]; then
  echo "API overview parity…"
  http_code="$(curl -s -o /tmp/testsaurus-parity-overview.json -w '%{http_code}' \
    -H "X-API-Key: $api_key" \
    "$api_base/projects/1/test-runs/142/reports?build=4")"
  if [ "$http_code" != "200" ]; then
    echo "API failed HTTP $http_code:" >&2
    head -c 400 /tmp/testsaurus-parity-overview.json >&2
    echo >&2
    exit 1
  fi
  node -e "
const fs = require('fs');
const body = JSON.parse(fs.readFileSync('/tmp/testsaurus-parity-overview.json', 'utf8'));
const overview = body.data ?? body;
const summary = overview.summary ?? {};
const errors = [];
if (overview.status !== 'ready') errors.push('status ' + overview.status);
if (summary.total !== 66) errors.push('total ' + summary.total);
if ((summary.byOutcome?.passed ?? -1) !== 66) errors.push('passed ' + summary.byOutcome?.passed);
if (errors.length) { console.error('API parity FAILED:', errors.join('; ')); process.exit(1); }
console.log('API parity OK:', { status: overview.status, total: summary.total, passed: summary.byOutcome?.passed });
"
else
  echo "API skipped (set TESTSAURUS_API_KEY or pass --api-key)"
fi

echo "All parity checks passed."
