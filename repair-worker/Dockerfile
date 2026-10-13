FROM node:24-bookworm-slim

ARG CODEX_CLI_VERSION
RUN test -n "$CODEX_CLI_VERSION" \
  && apt-get update \
  && apt-get install -y --no-install-recommends bubblewrap ca-certificates git gosu \
  && rm -rf /var/lib/apt/lists/* \
  && npm install --global "@openai/codex@${CODEX_CLI_VERSION}" \
  && useradd --uid 10001 --create-home --shell /usr/sbin/nologin codex \
  && mkdir -p /home/codex/.codex /work \
  && chown -R codex:codex /home/codex

WORKDIR /app
COPY repair-worker/worker.mjs ./worker.mjs
RUN chmod 0555 /app/worker.mjs

ENV CODEX_HOME=/home/codex/.codex
CMD ["node", "/app/worker.mjs"]
