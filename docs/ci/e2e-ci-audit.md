# E2E suite in CI: audit

The suite in `e2e/` (Playwright + Testcontainers, `compose.e2e.yml`) was built for one
developer with local Docker. This page records what holds up on an unattended CI
runner, what was changed, and what is left.

"Observed" means read in the code or reproduced. "Inferred" means it follows from the
code but was not reproduced; the dry run checks those.

## Starting point

- `e2e.yml` had never run. It existed only on `release/refactor-hexagon-arch`, and
  GitHub lists a `workflow_dispatch` workflow only when it is on the default branch
  (`gh run list --workflow e2e.yml` returns 404). Nothing about the hosted-runner
  version was proven.
- `master` and `dev` carry 5 e2e specs; the release branch carries 39. PR runs to
  `dev` and `master` exercise the old suite until the release branch merges.
- The org is on the free plan and the repo is private, so branch protection and
  rulesets are unavailable (403). E2E results are advisory.

## Findings

| # | Finding | Status |
|---|---|---|
| 1 | Host ports are fixed and loopback-only (3300, 3301, 3900–3902, 3905, 35432); fixtures and the frontend image hard-code `127.0.0.1` (observed). `compose.e2e.yml` also bind-mounts `./e2e/.generated/auth`, so the Docker daemon must share the runner's loopback **and** filesystem. A remote daemon breaks both (inferred). | Kept as a constraint: Docker on the runner host, one e2e job per host. Configurable ports are not cheap because `NEXT_PUBLIC_API_URL` is baked into the image. |
| 2 | `runtime-state.json` lived in one `os.tmpdir()` path per user (observed). | **Fixed.** `E2E_STATE_DIR` overrides it; CI uses the job's `RUNNER_TEMP`. |
| 3 | A cancelled or killed run skips `globalTeardown` (observed). Testcontainers registers the compose project with Ryuk, which reaps it about 10 s after the Node process dies (observed in `testcontainers` 11.14). Ryuk does not help when it is disabled, after a host crash, or when the next job starts within that window (inferred). | **Fixed.** `e2e/scripts/ci-cleanup.sh` removes `testsaurus-e2e-*` projects and fails if a harness port is still taken. Hosted runners are fresh per job, so CI runs it only after the suite (`always()`) to keep a leftover stack's logs; locally it clears a host after a killed run. |
| 4 | Every run builds backend and frontend as `testsaurus-e2e-<ts>-{backend,frontend}` (~1.3 GB). The images carry the compose project label, so Ryuk removes them after a normal run; a run Ryuk never reaped leaves them behind (observed: a clean run left none, a 5-day-old pair remained from an earlier one). Locally the build context included the untracked `work/` (1.5 GB). | **Fixed.** The cleanup script also removes leftover per-run images (the BuildKit cache stays warm), and `.dockerignore` excludes `e2e/`, `work/`, `.local/` and the report directories. CI reuses layers through the Actions cache (`compose.e2e.ci.yml`). |
| 5 | The host needs `docker compose` v2, `openssl` and a working Ryuk. The pinned RustFS digest is a multi-arch index (amd64 and arm64), and pgvector and `node:24-alpine` are multi-arch (observed). Anonymous Docker Hub pulls can hit rate limits. | Runbook covers it; `docker login` on the host. |
| 6 | The default 60 s test and 10 s expect timeouts were tuned on a quiet laptop. A saturated machine turned a clean run into 12 failures (observed). | **Fixed.** `E2E_TIMEOUT_FACTOR` scales both; CI uses 2. Explicit `test.setTimeout()` values are not scaled. On hosted runners each job has its own machine. |
| 7 | One shared stack, serial (`workers: 1`); the first synced user becomes super admin in `globalSetup` (observed). | Optional. Shard only across separate hosts (`--shard`; each shard runs its own `globalSetup`). |
| 8 | Container logs were saved only when startup failed (observed). | **Fixed.** `globalTeardown` writes `artifacts/compose.log` for the whole run; the cleanup script saves logs of leftover projects; both are uploaded. |
| 9 | Live smoke (`e2e/smoke/*`) is outside the e2e `testDir` and reads `e2e/.env.smoke` locally (observed). | The e2e gate never runs it and refuses a committed `.env.smoke`. Live smoke has its own workflow; see below. |
| 10 | `CI` toggles `forbidOnly` and the reporter. `E2E_BASE_URL` changes the target, but fixtures still assume the local fakes (observed). | Fine. It is not a way to test a deployed environment. |

## Where it runs

GitHub-hosted (`ubuntu-latest`), on every non-draft PR to `master`, `dev` and
`release/refactor-hexagon-arch`, on pushes to those branches, and by manual dispatch.
Minutes are billed to the `tyranocode` org's free plan (2,000 a month, shared with its
other private repos). A self-hosted runner was considered; the only available host is
the shared production VPS (Ubuntu 18.04, glibc too old for current actions and
Playwright), and it was decided not to change it.

## Live smoke in CI

`.github/workflows/live-smoke.yml` runs `e2e/smoke/` against real GitHub and the real
Jira issue on the same triggers as the e2e gate, including every PR (a deliberate
choice), one run at a time across the repo and never cancelled mid-run, so the specs'
own cleanup always completes. Tokens are repo secrets `SMOKE_GITHUB_PAT` and
`SMOKE_JIRA_PAT`; the other `SMOKE_*` settings are repo variables. With no provider
configured the job is skipped.

Because it runs on PRs, every PR's code and every package it installs can read both
tokens. Keep them narrow: a fine-grained GitHub PAT for the smoke repository only
(Actions read/write, Contents read), and a Jira account that can only work on the smoke
issue. Revoke and replace them if a dependency compromise is ever suspected. Whether the
Jira host is reachable from GitHub-hosted runners (it resolves to Cloudflare publicly
and to an internal address on the company network) is unverified until the first run;
if it is not, clear `SMOKE_JIRA_ISSUE` and the Jira spec is skipped.

## Left open

- Prebuilt images (a `build:`/`image:` switch in the harness) to cut cold runs.
- Sharding across hosts.
- Required checks need a paid plan; until then a red e2e run is a convention, not a block.
- A dedicated self-hosted VM would remove minute usage and keep a warm cache, if the
  free quota ever becomes tight.
