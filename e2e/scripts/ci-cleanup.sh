#!/usr/bin/env bash
# Remove what an earlier e2e run left behind on this Docker host, then fail if a
# harness port is still taken.
#
# Usage: e2e/scripts/ci-cleanup.sh [log-dir]
#
# A cancelled or killed run never reaches globalTeardown. Ryuk normally reaps its
# containers about 10 s later, but not when Ryuk is disabled, the host crashed, or
# the next job starts first. CI runs it after the suite to keep a leftover stack's
# logs; locally it clears a host after a killed run.
#
# Every run is a compose project named testsaurus-e2e-<timestamp> and builds
# testsaurus-e2e-<timestamp>-{backend,frontend} images (~1.3 GB). Ryuk removes them
# with the project; a run it never reaped leaves them, so they are removed here too.
# BuildKit's layer cache is kept, so rebuilds stay warm.
#
# With a log directory, each leftover project's logs are saved there first.
# Do not run it while a suite is running on the same Docker host.
set -euo pipefail

log_dir="${1:-}"
project_pattern='^testsaurus-e2e-[0-9]+$'
# Host ports published by compose.e2e.yml.
ports=(3300 3301 3900 3901 3902 3905 35432)

projects=$(
  {
    docker ps -a --filter label=com.docker.compose.project --format '{{.Label "com.docker.compose.project"}}'
    docker volume ls --filter label=com.docker.compose.project --format '{{.Label "com.docker.compose.project"}}'
    docker network ls --filter label=com.docker.compose.project --format '{{.Label "com.docker.compose.project"}}'
  } | grep -E "$project_pattern" | sort -u || true
)

for project in $projects; do
  echo "Removing leftover e2e compose project $project"
  if [ -n "$log_dir" ]; then
    mkdir -p "$log_dir"
    docker compose -p "$project" logs --no-color --timestamps > "$log_dir/$project.log" 2>&1 || true
  fi
  docker compose -p "$project" down --volumes --remove-orphans || true
  # down without the compose file can miss anonymous volumes and networks.
  docker ps -aq --filter "label=com.docker.compose.project=$project" | xargs -r docker rm -fv
  docker volume ls -q --filter "label=com.docker.compose.project=$project" | xargs -r docker volume rm -f
  docker network ls -q --filter "label=com.docker.compose.project=$project" | xargs -r docker network rm
done

images=$(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^testsaurus-e2e-[0-9]+-(backend|frontend):' || true)
if [ -n "$images" ]; then
  echo "Removing per-run e2e images:"
  echo "$images"
  echo "$images" | xargs docker rmi -f > /dev/null
fi

busy=()
for port in "${ports[@]}"; do
  if (exec 3<> "/dev/tcp/127.0.0.1/$port") 2> /dev/null; then
    busy+=("$port")
  fi
done
if [ "${#busy[@]}" -gt 0 ]; then
  echo "::error::E2E host ports still in use after cleanup: ${busy[*]}. Something outside the harness holds them (see e2e/README.md)." >&2
  exit 1
fi
echo "E2E host is clean; ports ${ports[*]} are free."
