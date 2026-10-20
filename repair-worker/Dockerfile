FROM node:24-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20

ARG CURSOR_CLI_VERSION=2026.10.16-e3cb207
COPY repair-worker/cursor-checksums.txt /tmp/cursor-checksums.txt
COPY repair-worker/install-cursor.sh /tmp/install-cursor.sh
RUN apt-get update \
  && apt-get install -y --no-install-recommends bubblewrap ca-certificates curl git gosu util-linux \
  && rm -rf /var/lib/apt/lists/* \
  && sh /tmp/install-cursor.sh "$CURSOR_CLI_VERSION" \
  && rm /tmp/install-cursor.sh \
  && useradd --uid 10001 --create-home --shell /usr/sbin/nologin repair-agent \
  && mkdir -p /home/repair-agent/.config/cursor /home/repair-agent/.cursor /work \
  && chown -R repair-agent:repair-agent /home/repair-agent

WORKDIR /app
COPY repair-worker/package.json repair-worker/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY repair-worker/build-runner.mjs repair-worker/worker.mjs repair-worker/process-runner.mjs repair-worker/cursor-runner.mjs repair-worker/cursor-events.mjs repair-worker/cursor-usage.mjs repair-worker/cursor-runtime.mjs repair-worker/activity-log.mjs repair-worker/lease.mjs repair-worker/repair-report.mjs ./
COPY shared/src/automation-repair-policy.ts ./automation-repair-policy.mts
COPY shared/src/automation-repair-triage.ts ./automation-repair-triage.mts
COPY shared/src/automation-repair-trace.ts ./automation-repair-trace.mts
RUN chmod 0555 /app/worker.mjs

ENV REPAIR_RUNTIME_IMAGE=node:24-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20
ENV CURSOR_CLI_VERSION=${CURSOR_CLI_VERSION}
ENV REPAIR_CURSOR_MODEL=composer-2.5
ENV HOME=/home/repair-agent
ENV CURSOR_AGENT_DISABLE_DEBUG_LOG=1
CMD ["flock", "--no-fork", "--nonblock", "/work/.repair-worker.lock", "node", "/app/worker.mjs"]
