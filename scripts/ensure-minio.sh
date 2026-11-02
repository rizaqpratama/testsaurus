#!/bin/sh
# LOCAL WORKSTATION ONLY — optional helper for host `npm run dev` / `npm run minio:up`.
# Not invoked from Docker images, CI, or deployed stacks (see docker-compose.minio.yml).
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
env_file="$root/backend/.env"
endpoint="${S3_ENDPOINT:-http://localhost:9000}"

if [ -f "$env_file" ]; then
  from_env="$(awk -F= '$1 == "S3_ENDPOINT" { sub(/^[^=]*=/, ""); print; exit }' "$env_file")"
  [ -n "$from_env" ] && endpoint="$from_env"
fi

health_url="${endpoint%/}/minio/health/live"

if curl -sf "$health_url" >/dev/null 2>&1; then
  echo "[minio] Object storage is up ($endpoint)"
  exit 0
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[minio] WARN: Nothing listens on $endpoint and Docker is not installed." >&2
  exit 0
fi

if ! docker info >/dev/null 2>&1; then
  echo "[minio] WARN: Nothing listens on $endpoint — start Docker Desktop, then: npm run minio:up" >&2
  exit 0
fi

echo "[minio] Starting local object storage ($endpoint)..."
docker compose -f "$root/docker-compose.minio.yml" up -d s3

attempt=0
while [ "$attempt" -lt 45 ]; do
  if curl -sf "$health_url" >/dev/null 2>&1; then
    echo "[minio] Ready at $endpoint (console http://localhost:9001). Restart backend if it logged ECONNREFUSED at boot."
    exit 0
  fi
  attempt=$((attempt + 1))
  sleep 1
done

echo "[minio] WARN: Container started but $health_url did not become healthy in time." >&2
exit 0
