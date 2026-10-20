#!/bin/sh
set -eu
script_dir="$(cd "$(dirname "$0")" && pwd)"
image="${1:-testsaurus-repair-worker:opencode-candidate}"
# Account-free isolation regression using the same hardening as Compose.
# No host credentials, application mounts, API connections, or persistent volumes.
docker run --rm --read-only \
  --tmpfs /tmp:size=512m,mode=1777 --tmpfs /work \
  --security-opt no-new-privileges:true --security-opt "seccomp=$script_dir/seccomp.json" \
  --cap-drop ALL --cap-add KILL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add SETUID --cap-add SETGID \
  -e TESTSAURUS_REPAIR_API_URL=http://unused.invalid/api/v1 \
  -e AUTOMATION_REPAIR_WORKER_TOKEN=test-worker-sentinel \
  -e REPAIR_GITHUB_READ_TOKEN=test-github-sentinel \
  "$image" node /app/worker.mjs --check-isolation
