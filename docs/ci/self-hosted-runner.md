# Self-hosted CI runner

> **Status: not in use.** Node CI and E2E run on GitHub-hosted runners. This page is the
> plan for moving them to a self-hosted runner later, preferably on a separate small VM.
> Running it on the shared VPS needs host changes (a new user, its own Docker, and
> closing world-readable `.env` files and dumps first), which were not made.

Node CI (`build_and_test.yml`) and the E2E release gate (`e2e.yml`) can run on one
self-hosted runner. On the shared VPS, which also hosts the production and dev stacks,
the runner is built to be **less** privileged than the deploy user. On a dedicated VM
the same image and steps apply; skip the host-specific parts (steps 1, 5 and 7).

## The host

Facts this setup is built around (checked 2026-11-10):

| | |
|---|---|
| OS | Ubuntu 18.04, kernel 5.4 (GCP), x86_64, **glibc 2.27** |
| cgroups | v1 |
| Size | 16 vCPU, 125 GB RAM, ~59 GB disk free (90% used) |
| Docker | 24.0.2 rootful (prod, dev and other stacks), `docker-ce-rootless-extras` installed |
| E2E ports | 3300, 3301, 3900, 3901, 3902, 3905, 35432 all free |

Current GitHub actions, Node 24 and Playwright need glibc 2.28 or newer, so **nothing
runs on the host directly**. The runner runs in a container (`ci/runner/`, Ubuntu 24.04)
on a **dedicated rootless Docker daemon** owned by the `ci-runner` user. The E2E stack
starts as sibling containers on that same daemon. The image's Docker CLI and Compose
were checked against a 24.0.2 daemon (build, health wait, port publish, teardown).

## Security model

Runner jobs execute code from pull requests. The repo is private, fork PR workflows are
off, and anyone with write access can already push to `dev`. What must not happen is a
PR job gaining what the deploy user has:

- **Own daemon.** `ci-runner`'s rootless Docker has its own socket and storage. Its jobs
  cannot see, stop or exec into the prod and dev containers, volumes or images.
- **Unprivileged.** Root in the runner container is `ci-runner` on the host: no sudo,
  not in the `docker` group, no access to the prod Docker socket.
- **Capped** on CPU and memory, so a run cannot starve production (step 5).
- **Fenced from host services** (step 7). Many host services listen on `0.0.0.0`
  (Redis 6379, the ticket-triage Postgres 7602, the prod and dev apps); an iptables
  owner rule stops `ci-runner` from connecting to any of the host's own addresses.
- **Own labels only.** Registered with `--no-default-labels`, so it never picks up a
  job asking for `self-hosted`. Any other runner on this host (the deploy runner) must
  do the same.

The E2E suite needs no secrets; never give this runner's jobs repository secrets.

## 1. Check before changing anything

On the VPS (checked 2026-11-10) `/home/ubuntu` is world-traversable and prod and dev
`.env` files and database dumps are world-readable, so a new user could read them. Close
that first. Host nginx (`www-data`) serves two web roots under `/home/ubuntu`, so give it
traverse-only access with an ACL instead of leaving the home directory open.

As `ubuntu`:

```bash
ls -ld /home/ubuntu /home/ubuntu/docker /home/ubuntu/docker/testsaurus*
stat -c '%a %U %n' /home/ubuntu/docker/testsaurus*/.env
ps -eo user= | sort -u
awk -F: '{print $2+$3}' /etc/subuid | sort -n | tail -1
```

If `/home/ubuntu` is world-readable (`drwxr-xr-x`) and no non-root service user needs
it, close it: `sudo chmod o-rwx /home/ubuntu`. Production `.env` files should not be
readable by other users in any case.

## 2. The `ci-runner` user

```bash
sudo useradd --create-home --shell /bin/bash ci-runner
grep ci-runner /etc/subuid /etc/subgid || echo "NO SUBUID RANGE"
sudo loginctl enable-linger ci-runner     # its Docker keeps running without a login
```

Without a subuid range, add one above the highest existing end from step 1:
`sudo usermod --add-subuids <start>-<start+65535> --add-subgids <start>-<start+65535> ci-runner`.
Do not add `ci-runner` to `docker` or `sudo`.

## 3. Rootless Docker for `ci-runner`

```bash
sudo -iu ci-runner
export XDG_RUNTIME_DIR=/run/user/$(id -u)
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
dockerd-rootless-setuptool.sh install
cat >> ~/.bashrc <<'EOF'
export XDG_RUNTIME_DIR=/run/user/$(id -u)
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/docker.sock
EOF
source ~/.bashrc
docker info --format 'security={{.SecurityOptions}} driver={{.Driver}} root={{.DockerRootDir}}'
docker run --rm hello-world
```

`security=` must include `rootless`, and the driver should be `overlay2` (`vfs` works
but is slow and uses far more disk). `slirp4netns` is not installed on this host; the
rootless package falls back to its bundled network driver.

## 4. Build and register the runner container

Copy `ci/runner/` from the repository without touching any deployment checkout. As
`ubuntu` (a `fetch` does not change the dev working tree):

```bash
cd ~/docker/testsaurus_dev
git fetch origin <branch that has ci/runner>
sudo mkdir -p /home/ci-runner/runner-image
git archive FETCH_HEAD ci/runner | sudo tar -x --strip-components=2 -C /home/ci-runner/runner-image
sudo chown -R ci-runner:ci-runner /home/ci-runner/runner-image
```

As `ci-runner`:

```bash
sudo -iu ci-runner
mkdir -p ~/runner-work
cd ~/runner-image
printf 'DOCKER_SOCKET=/run/user/%s/docker.sock\nRUNNER_WORKDIR=%s/runner-work\n' "$(id -u)" "$HOME" > .env
docker compose build
```

In GitHub, open **Settings → Actions → Runners → New self-hosted runner** and copy only
the token from the `./config.sh --token …` line (valid for one hour). Then:

```bash
read -rs RUNNER_TOKEN && export RUNNER_TOKEN      # paste the token; it is not echoed
docker compose run --rm runner configure
unset RUNNER_TOKEN
docker compose up -d
docker compose logs --tail 20                     # expect "Listening for Jobs"
```

The runner appears as `vps-ci` with labels `testsaurus-ci` and `testsaurus-e2e`. The
registration lives in the `runner-state` volume, so `docker compose up -d --build`
after an image change needs no new token. Docker Hub pulls are anonymous; if they hit
rate limits, run `docker compose exec runner docker login` with a read-only token.

## 5. Resource caps (as `ubuntu`)

The rootless daemon, the runner container and every E2E container run under
`ci-runner`'s systemd slice. This host uses cgroup v1, so the memory setting is
`MemoryLimit`:

```bash
uid=$(id -u ci-runner)
sudo systemctl set-property "user-$uid.slice" CPUQuota=600% MemoryLimit=16G
systemctl show "user-$uid.slice" -p CPUQuotaPerSecUSec -p MemoryLimit
```

Six cores and 16 GB leave production most of the machine; an E2E run peaks well below
that. Per-container limits are not available to rootless Docker on cgroup v1.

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

## 7. Fence `ci-runner` off from host services (as `ubuntu`)

Rootless containers reach the outside through processes owned by `ci-runner`, so one
owner rule covers the runner and every E2E container. It allows DNS and rejects TCP to
any address of this host; the E2E stack is unaffected because the runner reaches it
inside the rootless daemon's own network.

```bash
sudo iptables -I OUTPUT 1 -m owner --uid-owner ci-runner -m addrtype --dst-type LOCAL -p tcp -j REJECT
sudo iptables -I OUTPUT 1 -m owner --uid-owner ci-runner -m addrtype --dst-type LOCAL -p tcp --dport 53 -j ACCEPT
# Check: from the runner, a prod port must be refused, GitHub must work.
sudo -iu ci-runner docker compose -f ~/runner-image/compose.yml exec runner \
  bash -c 'curl -sS -m 3 http://127.0.0.1:3001/ || true; curl -sSI -m 5 https://github.com | head -1'
```

The first curl should fail; inside the rootless network namespace there is nothing on
3001, and on the host the rule refuses it. Persist the rules with
`sudo apt-get install iptables-persistent` (it offers to save the current rules), or
re-add them at boot. Remove them with the same commands using `-D` instead of `-I OUTPUT 1`.

## How a run uses the host

- One runner means one job at a time: Node CI and E2E queue behind each other, which
  keeps `yarn build` from competing with the suite.
- A newer push to a PR cancels that PR's older run.
- `e2e/scripts/ci-cleanup.sh` runs before the suite and again in an `always()` step:
  it removes leftover `testsaurus-e2e-*` compose projects and per-run images and fails if
  a harness port is still taken.
- The BuildKit cache (in `ci-runner`'s Docker) and the `browsers` volume persist, so warm
  runs skip most of the image build and the browser download (cold about 19 minutes,
  warm about 3).
- Artifacts (Playwright report, `artifacts/compose.log`, traces, leftover-project logs)
  are kept 14 days.

## Maintenance

The disk is 90% full, and the E2E cache needs about 15–20 GB. Weekly, as `ci-runner`
(`crontab -e`; cron does not read `.bashrc`):

```cron
0 4 * * 0 DOCKER_HOST=unix:///run/user/<uid>/docker.sock docker builder prune -f --filter until=168h && DOCKER_HOST=unix:///run/user/<uid>/docker.sock docker image prune -f
```

- **Disk:** `docker system df` as `ci-runner`. When it is tight, `docker builder prune -af`;
  the next run is cold.
- **Runner upgrades:** the runner updates itself inside the container. To refresh the
  image (new Playwright base or Docker CLI), copy `ci/runner/` again (step 4) and
  `docker compose up -d --build`.
- **Playwright:** when `@playwright/test` in `e2e/package-lock.json` changes, bump the
  base image tag in `ci/runner/Dockerfile` to match, so system libraries keep up.
- **Host Docker upgrades** also restart the rootless daemon: `systemctl --user restart docker`
  as `ci-runner`, then `docker compose up -d` in `~/runner-image`.

## Recovering

**A job is stuck or the host was rebooted mid-run.** Cancel the run in Actions. Then:

```bash
sudo -iu ci-runner
cd ~/runner-image
docker compose exec runner bash -c 'cd "$RUNNER_WORKDIR"/testsaurus/testsaurus && e2e/scripts/ci-cleanup.sh'
docker compose restart runner
```

**Cleanup says a port is in use.** Inside the rootless daemon that means a leftover
container: `docker ps` as `ci-runner`. On the host, `sudo ss -ltnp` shows whether another
stack started publishing an E2E port; the two cannot share it.

**The runner is offline.** Queued jobs wait up to 24 hours, then fail; nothing blocks a
merge. Delete `NODE_CI_RUNS_ON` to put Node CI back on GitHub-hosted. Check
`docker compose ps` and `docker compose logs` in `~/runner-image`.

**Rootless Docker is down.** `systemctl --user status docker` as `ci-runner`. If
`/run/user/<uid>` is missing, linger is off: `sudo loginctl enable-linger ci-runner`.
