# GitHub Actions runner for the VPS, run on ci-runner's rootless Docker.
# The host is Ubuntu 18.04 (glibc 2.27); current actions, Node and Playwright need a
# newer glibc, so the runner lives in this Ubuntu 24.04 image instead of on the host.
# The Playwright base supplies Chromium's system libraries; the job still installs the
# browser version e2e/package-lock.json asks for into /ms-playwright (a cached volume).
FROM mcr.microsoft.com/playwright:v1.62.1-noble

ARG DEBIAN_FRONTEND=noninteractive

# Docker CLI, Compose and Buildx only; the daemon is ci-runner's rootless dockerd on the host.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git gnupg jq openssl unzip tini \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc \
 && echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin docker-buildx-plugin \
 && rm -rf /var/lib/apt/lists/*

# The runner updates itself after registration; the version here is only the starting point.
WORKDIR /actions-runner
RUN version=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r .tag_name | sed 's/^v//') \
 && curl -fsSL "https://github.com/actions/runner/releases/download/v${version}/actions-runner-linux-x64-${version}.tar.gz" | tar -xz \
 && ./bin/installdependencies.sh \
 && rm -rf /var/lib/apt/lists/*

# Root inside a rootless container is the unprivileged ci-runner user on the host.
ENV RUNNER_ALLOW_RUNASROOT=1

COPY start.sh /usr/local/bin/start-runner
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/start-runner"]
CMD ["run"]
