#!/bin/sh
# Copy a build's retained Allure zip from QA object storage into local MinIO
# and queue native report generation.
#
# After scripts/refresh-local-db.sh, ingest rows still point at QA keys such as
# run-plan/<github-run>/attempt-N/nv_reports.zip. Local MinIO does not have
# those objects, so the report worker fails with "The specified key does not exist."
#
# Usage:
#   scripts/seed-local-allure-report.sh --run 142 --build 8
#
# The local backend must be running (`npm run dev`) so the report worker can
# claim the queued generation. QA MinIO defaults match
# scripts/backfill-local-ingest-from-qa-minio.sh.
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
exec node "$root/scripts/seed-local-allure-report.cjs" "$@"
