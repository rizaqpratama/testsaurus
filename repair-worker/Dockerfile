FROM node:24-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20

RUN apt-get update \
  && apt-get install -y --no-install-recommends bubblewrap ca-certificates git gosu ripgrep util-linux \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 10001 --create-home --shell /usr/sbin/nologin repair-agent \
  && mkdir -p /work /opt/opencode
WORKDIR /app
COPY repair-worker/package.json repair-worker/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
  && node -e 'const fs=require("node:fs"); const name=process.arch==="x64"?"opencode-linux-x64-baseline":"opencode-linux-arm64"; fs.symlinkSync(`/app/node_modules/${name}/bin/opencode`,"/opt/opencode/opencode")'
COPY repair-worker/worker.mjs repair-worker/build-runner.mjs repair-worker/evidence.mjs repair-worker/investigation-context.mjs \
  repair-worker/process-runner.mjs repair-worker/activity-log.mjs repair-worker/execution-trace.mjs \
  repair-worker/lease.mjs repair-worker/repair-report.mjs repair-worker/workspace-checkpoint.mjs \
  repair-worker/opencode-bootstrap.mjs repair-worker/opencode-events.mjs repair-worker/opencode-plugin.mjs \
  repair-worker/opencode-preflight.mjs repair-worker/opencode-provider.mjs repair-worker/opencode-runner.mjs \
  repair-worker/opencode-runtime.mjs repair-worker/opencode-smoke.mjs repair-worker/provider-failure.mjs \
  repair-worker/provider-policy.mjs repair-worker/provider-usage.mjs repair-worker/deepseek.mjs ./
COPY repair-worker/pool.mjs repair-worker/provider-coordinator.mjs repair-worker/provider-permit.mjs \
  repair-worker/opencode-budget-plugin.mjs repair-worker/opencode-final-turn.mjs \
  repair-worker/opencode-offline-smoke.mjs repair-worker/opencode-final-turn-smoke.mjs ./
COPY repair-worker/opencode-shell.sh ./
RUN chmod 0555 /app/opencode-shell.sh
COPY shared/src/automation-repair-policy.ts ./automation-repair-policy.mts
COPY shared/src/automation-repair-triage.ts ./automation-repair-triage.mts
ENV REPAIR_RUNTIME_IMAGE=testsaurus-opencode-1.19.3-bounded-triage-v3
ENV HOME=/home/repair-agent
CMD ["flock", "--no-fork", "--nonblock", "/work/.repair-worker.lock", "node", "/app/pool.mjs"]
