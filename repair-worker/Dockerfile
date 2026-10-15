FROM node:24-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20

ARG CODEX_CLI_VERSION
RUN test -n "$CODEX_CLI_VERSION" \
  && apt-get update \
  && apt-get install -y --no-install-recommends bubblewrap ca-certificates git gosu util-linux \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global "@openai/codex@${CODEX_CLI_VERSION}" \
  && useradd --uid 10001 --create-home --shell /usr/sbin/nologin codex \
  && mkdir -p /home/codex/.codex /work \
  && chown -R codex:codex /home/codex

WORKDIR /app
COPY repair-worker/worker.mjs repair-worker/repair-prompts.mjs repair-worker/repair-report.mjs repair-worker/proposal-revision.mjs repair-worker/process-runner.mjs repair-worker/codex-runner.mjs repair-worker/codex-usage.mjs repair-worker/lease.mjs ./
COPY shared/src/automation-repair-policy.ts ./automation-repair-policy.mts
COPY shared/src/automation-repair-triage.ts ./automation-repair-triage.mts
COPY shared/src/automation-repair-decisions.ts ./automation-repair-decisions.mts
COPY repair-worker/evals ./evals
RUN chmod 0555 /app/worker.mjs

ENV REPAIR_RUNTIME_IMAGE=node:24-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20
ENV CODEX_HOME=/home/codex/.codex
CMD ["flock", "--no-fork", "--nonblock", "/home/codex/.codex/.repair-worker.lock", "node", "/app/worker.mjs"]
