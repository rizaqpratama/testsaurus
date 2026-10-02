# Issue #110: Local runner Phase 4 plan (phased orchestration)

## Goal

Validate **phase-sequential `run.sh`** on a developer machine **before** publishing `qa-qax-runner-scripts` or dispatching through GHA (which ingests to **prod** Testsaurus).

This plan proves:

1. `NV_QA_TESTSAURUS_PLAN=1` → phased path (not legacy YAML-order batch).
2. **P0 runs before P2** with the api-only [`phase4-poc-job-plan.yaml`](../../examples/phase4-poc-job-plan.yaml).
3. **P0 failure does not skip P2** (sequential phases, aggregate failure at end).
4. **Intersection** — P0 job runs `POC-1` only; P2 job runs `POC-3` only (`NV_QA_TESTSAURUS_TEST_CASES=POC-1,POC-3`).

Out of scope for local runner: GHA self-hosted runners, GAR image pull, prod ingest unless explicitly enabled.

---

## Repos and paths

| Repo | Typical path | Role |
|------|----------------|------|
| **testsaurus** | `…/testsaurus` | Plan YAML, seed script, this doc |
| **qa-qax-runner-scripts** | `…/qa-qax-runner-scripts` | **Local** phased `run.sh` / `run-local.sh` (unpublished OK) |
| **qa-qax-automation-poc** | `/tmp/qa-qax-automation-poc` or clone | Features, `job_configs/`, `.env`, Dockerfile |

```text
qa-qax-automation-poc/          ← NV_QA_REPO_ROOT
├── .env                        ← secrets (never commit)
├── job_configs/DEMO-QAX.yaml   ← copy from testsaurus examples
├── tests/features/api/oc.feature
└── Dockerfile

qa-qax-runner-scripts/          ← run-local.sh lives here
├── run.sh
├── lib/plan_orchestration.sh
└── run-local.sh
```

---

## Prerequisites

### Tools

| Tool | Used for |
|------|-----------|
| `uv` | `write_ci_dotenv.py`, BDD tag count, plan parse |
| `docker` | Phase C containers (`run-local.sh`) |
| `mc` | MinIO restore/upload (optional if jobs skip restore) |
| `zip` / `unzip` | Job artifact zips |

### POC `.env`

Copy from team `env.example` / existing local QA setup. Minimum vars enforced by `run-local.sh`:

- `IMAGE_NAME`
- `NV_QA_JOB_CONFIG` (set to `DEMO-QAX` for this plan)
- `GITHUB_REF_NAME` (`master`)
- `BUILD_NUMBER` (or let `run-local.sh` default `local-<timestamp>`)
- `UV_INDEX_NV_USERNAME` / `UV_INDEX_NV_PASSWORD`
- `MINIO_ENDPOINT` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY`

Plus whatever the **api** automation image needs (operator creds, DB hosts, etc.) — same as any local POC run.

### Network

Reachability to MinIO, Nexus/uv index, and QA APIs as required by `oc.feature` scenarios. If infra is down, you can still complete **Tier A** and **Tier B** below.

---

## Test tiers

Run in order. Stop at the highest tier your environment supports.

### Tier A — Orchestration unit tests (no Docker)

**When:** Every change to `lib/plan_orchestration.sh` or `parse_job_config.py`.

```bash
cd qa-qax-runner-scripts
uv run pytest test_plan_orchestration.py test_parse_job_config.py -q
```

**Exit:** 14 tests green; phased order + continue-on-failure covered with mocks.

---

### Tier B — Local orchestration logs (Docker optional: skip containers)

**When:** Before pushing runner scripts; validates real plan YAML + marker detection.

1. Install plan:

```bash
export POC_ROOT=/tmp/qa-qax-automation-poc   # your clone
cp testsaurus/docs/examples/phase4-poc-job-plan.yaml \
   "$POC_ROOT/job_configs/DEMO-QAX.yaml"
```

2. Export run scope (matches Testsaurus subset run):

```bash
export NV_QA_REPO_ROOT="$POC_ROOT"
export NV_QA_JOB_CONFIG=DEMO-QAX
export GITHUB_REF_NAME=master
export NV_QA_TESTSAURUS_TEST_CASES=POC-1,POC-3
```

3. **Dry orchestration** — run Phase B prep only by invoking parse + manual check, or full `run-local.sh` with containers failing fast (still shows phase headers in log).

Preferred full command (uses **local** runner tree):

```bash
cd qa-qax-runner-scripts
export SKIP_PHASE_D=1          # default in run-local.sh; skip merge/ingest
bash run-local.sh --no-build # add image build once if IMAGE_NAME missing locally
```

4. **Capture log** to file:

```bash
bash run-local.sh --no-build 2>&1 | tee /tmp/phase4-local-run.log
```

**Verify in log:**

| # | Pattern | Expected |
|---|---------|----------|
| 1 | `NV_QA_TESTSAURUS_PLAN=1` | Present |
| 2 | `===== PHASE P0 start` | Before P2 |
| 3 | `===== PHASE P2 start` | After P0 block |
| 4 | `Phase4 P0 API smoke` / `Phase4 P2 API follow-up` | Job names from YAML |
| 5 | `continuing to next phase` | Only if P0 job failed |
| 6 | No `===== PHASE P0 start` after P2 | Phases not interleaved |

**Legacy control** — remove marker from plan env (or use old git YAML without marker):

```bash
# Expect NO phased headers; jobs run in YAML list order only
grep 'PHASE P0 start' /tmp/phase4-local-run.log && echo UNEXPECTED || echo OK
```

**Exit:** Log proves phase order; container/test failures are acceptable for this tier.

---

### Tier C — Full local run (containers + reports)

**When:** Tier B logs look correct; you have Docker image + QA secrets.

```bash
cd qa-qax-runner-scripts
export SKIP_PHASE_D=0          # enable merge under ./nv_reports
export NV_QA_REPO_ROOT="$POC_ROOT"
bash run-local.sh              # builds image if needed
```

**Verify:**

- `nv_reports/junit/junit.xml` exists under POC root after run.
- Per-job workdirs under `test-run-dir/` (run-local’s `QA_JOBS_DIR`).
- Exit code non-zero if any scenario failed; zero if all passed.

**Exit:** Same phase log checks as Tier B + artifacts on disk.

---

### Tier D — Local Testsaurus ingest (optional)

**When:** You want the **local** Testsaurus UI updated (not prod).

1. Start local stack (`npm run dev:backend`, `npm run dev:frontend`).
2. Create automated run on **localhost** with plan `DEMO-QAX`, cases `POC-1`, `POC-3` (seed script or manual).
3. In POC `.env` before `run-local.sh`:

```bash
NV_QA_TESTSAURUS_API_BASE_URL=http://localhost:3001
NV_QA_TESTSAURUS_KEY=<project-scoped API key>
NV_QA_TESTSAURUS_TEST_RUN_ID=<local run id>
SKIP_PHASE_D=0
```

4. Re-run Tier C.

**Verify:** Local run execution moves off `pending`; ingest completes on local DB.

**Note:** This is independent of GHA prod ingest. Do **not** point prod URL from a laptop unless intentional.

---

## Suggested schedule

| Step | Tier | Owner | Done when |
|------|------|-------|-----------|
| 1 | A | Dev | pytest green on branch |
| 2 | B | Dev | Phase log order confirmed |
| 3 | C | Dev | JUnit produced (pass or fail) |
| 4 | D | Optional | Local UI shows results |
| 5 | GHA + prod TS | QA | Separate plan after runner push |

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|----------------|-----|
| Legacy batch (no `PHASE P0`) | Marker missing from plan YAML | Use `phase4-poc-job-plan.yaml`; check `NV_QA_TESTSAURUS_PLAN: "1"` |
| `No runnable jobs after tag pre-check` | Tags don’t match features | Confirm `@POC-1` / `@POC-3` in `oc.feature` |
| Job skipped (intersection empty) | `NV_QA_TESTSAURUS_TEST_CASES` wrong | Export `POC-1,POC-3` |
| P2 before P0 in log | Old runner scripts | Run from **local** `qa-qax-runner-scripts`, not cloned `master` |
| `mc` / MinIO errors | Network or creds | Fix `.env` or use fresh `BUILD_NUMBER` |
| Container fails immediately | Image / secrets | `--debug-container`; fix `IMAGE_NAME` build |
| Ingest 404 on local | Wrong run id or API URL | Match `NV_QA_TESTSAURUS_TEST_RUN_ID` to local run |

---

## What local runner does *not* replace

- **GHA workflow** checkout of `qa-qax-runner-scripts@master` — pin a branch after merge.
- **Prod Testsaurus** dispatch/ingest loop — use prod UI + GHA when runner is published.
- **Self-hosted runner** env (GAR, WIF, podman on GKE).

---

## Related docs

- [`docs/examples/phase4-poc-runbook.md`](../../examples/phase4-poc-runbook.md) — YAML + case selection
- [`docs/examples/phase4-poc-job-plan.yaml`](../../examples/phase4-poc-job-plan.yaml) — api-only P0/P2 plan
- [`2026-10-02-issue-110-runner-execution-semantics.md`](2026-10-02-issue-110-runner-execution-semantics.md) — runner implementation phases
- [`qa-qax-runner-scripts` README](https://github.com/ninja-van/qa-qax-runner-scripts) — `run-local.sh` prerequisites

---

## Team alignment

**Local runner** validates execution semantics on the developer machine. **GHA + prod Testsaurus** validates the full product loop after `qa-qax-runner-scripts` is pushed and the workflow ref is updated.
