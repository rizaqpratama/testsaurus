# Self-hosted CI runner

Node CI (`build_and_test.yml`) and the E2E release gate (`e2e.yml`) run on one
self-hosted runner on the VPS. The same VPS hosts the production and dev stacks and
the deploy runner, so this runner is built to be **less**
privileged than the deploy user.

## Security model

Runner jobs execute code from pull requests. The repo is private, fork PR workflows
are off, and anyone with write access can already push to `dev`, so the people who
can reach this runner can already reach the host. What must not happen is a PR job
gaining what the deploy user has. The runner therefore:

- runs as its own user `ci-runner`: no sudo, not in the `docker` group, no read access
  to `~/docker/testsaurus*`, `.env` files or database dumps;
- uses **rootless Docker**, a separate daemon owned by `ci-runner`. Its jobs cannot
  see, stop or exec into the prod or dev containers, volumes or images;
- is capped on CPU and memory, so a run cannot starve production;
- is selected only by its own labels. Every runner in this repo is registered with
  `--no-default-labels`, so no job can land on the deploy runner by asking for
  `self-hosted` or `linux`.

What is left: the runner shares the kernel and the host's loopback, so PR code can open
connections to host-published ports such as the production Postgres. Keep production
services off host ports where you can, or block them for this user (step 7). The E2E
suite needs no secrets; never add repository secrets that this runner's jobs can read.

## Requirements

- Linux x64 or arm64, cgroup v2 (Ubuntu 22.04+ or Debian 12+).
- Room for a run next to production: about 4 vCPU and 8 GiB for the CI user at peak,
  plus 30 GB of disk for the Docker cache. A 3.8 GiB Docker VM failed while installing
  dependencies.
- Free host ports, used only during an E2E run: **3300, 3301, 3900, 3901, 3902, 3905,
  35432** (loopback). Check: `sudo ss -ltnp | grep -E ':(3300|3301|390[0-5]|35432)\b'`
  must print nothing.

## 1. Packages (as an admin)

```bash
sudo apt-get update
sudo apt-get install -y uidmap dbus-user-session slirp4netns \
  docker-ce-rootless-extras docker-compose-plugin openssl git curl jq unzip
# Chromium's system libraries; the browser itself is downloaded by the job.
sudo npx --yes playwright@1.62.1 install-deps chromium
```

`docker-ce-rootless-extras` comes from Docker's apt repository, which the deploy setup
already uses. The Playwright version should match `e2e/package-lock.json`.

## 2. The `ci-runner` user

```bash
sudo useradd --create-home --shell /bin/bash ci-runner
sudo loginctl enable-linger ci-runner   # keeps its rootless Docker running without a login
# Production material must not be readable by it:
sudo chmod 700 /home/<deploy-user>
```

Do not add it to `docker` or `sudo`.

## 3. Rootless Docker

```bash
sudo -iu ci-runner
dockerd-rootless-setuptool.sh install
systemctl --user enable --now docker
docker info --format '{{.SecurityOptions}}'   # must include name=rootless
docker login                                   # read-only Docker Hub token, avoids pull rate limits
```

The Docker Hub token is stored in `~ci-runner/.docker/config.json`. It is a host
credential and never a GitHub secret.

## 4. Register the runner

In GitHub: **Settings → Actions → Runners → New self-hosted runner → Linux**. Use the
download commands it shows, as `ci-runner` in `~/actions-runner`, then configure with
these flags instead of the defaults:

```bash
./config.sh --url https://github.com/tyranocode/testsaurus --token <token from the page> \
  --name vps-ci --labels testsaurus-ci,testsaurus-e2e --no-default-labels \
  --work _work --unattended
```

Tell the runner where rootless Docker is. Create `~/actions-runner/.env`
(`id -u` gives the uid):

```bash
DOCKER_HOST=unix:///run/user/<uid>/docker.sock
XDG_RUNTIME_DIR=/run/user/<uid>
# Ryuk mounts the Docker socket; rootless lives at a non-default path.
TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/run/user/<uid>/docker.sock
```

Install it as a service, as an admin, from `/home/ci-runner/actions-runner`:

```bash
sudo ./svc.sh install ci-runner && sudo ./svc.sh start
```

**The deploy runner** must also be registered with `--no-default-labels --labels
testsaurus-vps`, and the deploy job must ask for `runs-on: [testsaurus-vps]` only.
Otherwise any job asking for `self-hosted` could be routed to it.

## 5. Resource caps (as an admin)

The runner service runs the Node and Chromium processes; the containers run under the
user's systemd slice. Cap both, sized to leave production its share:

```bash
sudo systemctl set-property "actions.runner.tyranocode-testsaurus.vps-ci.service" CPUQuota=200% MemoryMax=4G
sudo systemctl set-property "user-$(id -u ci-runner).slice" CPUQuota=400% MemoryMax=8G
```

`systemctl list-units 'actions.runner.*'` shows the exact service name.

## 6. Point the workflows at it

Under **Settings → Secrets and variables → Actions → Variables**:

| Variable | Value | Effect |
|---|---|---|
| `NODE_CI_RUNS_ON` | `["testsaurus-ci"]` | Node CI moves off GitHub-hosted. Delete the variable to move it back. |
| `E2E_RUNS_ON` | `["testsaurus-e2e"]` | E2E starts running on PRs to `master`, `dev` and `release/refactor-hexagon-arch`. Delete it to stop PR runs. |
| `E2E_TIMEOUT_FACTOR` | optional, default `2` | Scales the suite's default timeouts. |

Manual runs (**Actions → E2E release gate → Run workflow**) always target
`testsaurus-e2e`. They appear there once `e2e.yml` is on `master`.

Keep **Settings → Actions → General → Fork pull request workflows** off, as it is now.

## 7. Optional: block production ports for this user

```bash
# Host processes owned by ci-runner may not open TCP to these ports.
sudo nft add table inet ci_guard
sudo nft add chain inet ci_guard out '{ type filter hook output priority 0; }'
sudo nft add rule inet ci_guard out meta skuid ci-runner tcp dport '{ 5433 }' reject
```

Add any other production or dev host port to the set. Rootless containers cannot reach
the host loopback anyway (`slirp4netns` disables it by default). Persist the rule in
`/etc/nftables.conf`.

## How a run uses the host

- One runner means one job at a time: Node CI and E2E queue behind each other, which
  keeps `yarn build` from competing with the suite.
- A newer push to a PR cancels that PR's older run.
- `e2e/scripts/ci-cleanup.sh` runs before the suite and again in an `always()` step:
  it removes leftover `testsaurus-e2e-*` compose projects and per-run images and fails if
  a harness port is still taken.
- The BuildKit cache and `~/.cache/ms-playwright` persist, so warm runs skip most of the
  image build and the browser download (cold about 19 minutes, warm about 3).
- Artifacts (Playwright report, `artifacts/compose.log`, traces, leftover-project logs)
  are kept 14 days.

## Maintenance

Weekly, as `ci-runner` (`crontab -e`):

```cron
0 4 * * 0 docker builder prune -f --filter until=168h && docker image prune -f
```

- **Disk:** `docker system df` as `ci-runner`. When it is tight, `docker builder prune -af`;
  the next run is cold.
- **Runner upgrades:** the runner updates itself by default. If it falls too far
  behind, GitHub stops sending it jobs; reinstall from step 4.
- **Docker upgrades:** `apt upgrade`, then `systemctl --user restart docker` as
  `ci-runner`. Do not upgrade during a run.
- **Node and Playwright:** the jobs install them (`setup-node`, `playwright install`).
  When `@playwright/test` changes major version, rerun the `install-deps` line from step 1.

## Recovering

**A job is stuck or the host was rebooted mid-run.** Cancel the run in Actions. Then,
on the host:

```bash
sudo -iu ci-runner
~/actions-runner/_work/testsaurus/testsaurus/e2e/scripts/ci-cleanup.sh
sudo systemctl restart "actions.runner.tyranocode-testsaurus.vps-ci.service"   # as an admin
```

**Cleanup says a port is in use.** Run `sudo ss -ltnp` to find the owner. If it is a
production or dev service, that stack has started publishing an E2E port; change one
side, because the two cannot share a port.

**The runner is offline.** Queued jobs wait up to 24 hours, then fail; nothing blocks a
merge. To keep Node CI running, delete `NODE_CI_RUNS_ON` and it falls back to
GitHub-hosted. E2E waits for the runner.

**Rootless Docker is down.** `systemctl --user status docker` as `ci-runner`. If
`/run/user/<uid>` is missing, linger is off: `sudo loginctl enable-linger ci-runner`.
