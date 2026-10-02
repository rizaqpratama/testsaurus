# Phase 4 — Local runner plan

Prove **phase-sequential orchestration** on your machine without GHA or prod ingest. Uses your **local** `qa-qax-runner-scripts` branch (unpublished phased code) and the POC automation checkout.

## Goal

| Verify | How |
|--------|-----|
| `NV_QA_TESTSAURUS_PLAN=1` → phased path | Log: `phase-sequential orchestration` |
| P0 before P2 | Log: `PHASE P0 start` before `PHASE P2 start` |
| Test-run intersection | P0 job runs `POC-1`; P2 job runs `POC-3` |
| Continue on P0 fail | P2 still runs; exit non-zero at end |
| Legacy unchanged | Plan without marker → no `PHASE P0 start` lines |

**Out of scope for this plan:** GHA dispatch, prod Testsaurus ingest, publishing runner to `master`.

---

## Repos and paths

| Path | Role |
|------|------|
| `testsaurus/` | Plan YAML, runbook, this doc |
| `qa-qax-runner-scripts/` | Local `run.sh` + `lib/plan_orchestration.sh` (phased code) |
| POC checkout (e.g. `/tmp/qa-qax-automation-poc`) | Features, `job_configs/`, `.env`, Dockerfile |

Set once:

```bash
export POC_ROOT=/tmp/qa-qax-automation-poc          # or your clone path
export RUNNER_ROOT=/Users/you/Workspace/qa/qax/qa-qax-runner-scripts
export TESTSAURUS_ROOT=/Users/you/Workspace/qa/qax/testsaurus
```

---

## Tier 0 — Orchestration unit tests (no infra)

Fast sanity before any Docker/MinIO:

```bash
cd "$RUNNER_ROOT"
uv run pytest test_plan_orchestration.py test_parse_job_config.py -q
```

Expect **14 passed**.

---

## Tier 1 — Local runner (main Phase 4)

### Prerequisites checklist

- [ ] **POC repo** cloned; `tests/features/api/oc.feature` has `@POC-1`, `@POC-3`
- [ ] **POC `.env`** from team template (`env.example` → `.env`); required vars per `run-local.sh`:
  - `IMAGE_NAME`, `NV_QA_JOB_CONFIG`, `BUILD_NUMBER`, `UV_INDEX_NV_*`, `MINIO_*`
  - QA URLs/secrets as needed for api scenarios to start (may still fail in container — phase **order** is visible in logs before that)
- [ ] **Docker** image built at least once: `docker build -t "$IMAGE_NAME" -f "$POC_ROOT/Dockerfile" "$POC_ROOT"`
- [ ] Host tools: `uv`, `docker`, `mc` (MinIO client configured for `MINIO_ENDPOINT`)
- [ ] **Local runner** checked out on branch with phased changes (not remote `master` unless merged)

### Step 1 — Install job plan YAML

Copy Testsaurus Phase 4 plan into POC `job_configs/`:

```bash
cp "$TESTSAURUS_ROOT/docs/examples/phase4-poc-job-plan.yaml" \
   "$POC_ROOT/job_configs/DEMO-QAX.yaml"
```

Confirm marker and api mode:

```bash
grep -E 'NV_QA_TESTSAURUS_PLAN|NV_QA_AUTOMATION_MODE|phase: P0|phase: P2|POC-1|POC-3' \
  "$POC_ROOT/job_configs/DEMO-QAX.yaml"
```

### Step 2 — Match GHA env (subset)

Add or export in shell before run (or append to POC `.env` for one run):

```bash
export NV_QA_REPO_ROOT="$POC_ROOT"
export NV_QA_JOB_CONFIG=DEMO-QAX
export GITHUB_REF_NAME=master
export BUILD_NUMBER="local-$(date +%s)"
export MAX_PARALLEL=1
export NV_QA_TESTSAURUS_TEST_CASES=POC-1,POC-3
```

Optional — skip MinIO/ingest noise for order-only testing:

```bash
export SKIP_PHASE_D=1    # run-local.sh default; merge/ingest skipped
```

### Step 3 — Run local orchestrator

```bash
cd "$RUNNER_ROOT"
bash run-local.sh --no-build
# first time: bash run-local.sh   # builds image
```

`run-local.sh` writes `.env.run` via `write_ci_dotenv.py`, sets `QA_JOBS_DIR=$POC_ROOT/test-run-dir`, `USE_SLIM_JOB_SRC=1`, then execs **local** `run.sh`.

### Step 4 — Read logs (success criteria)

```text
NV_QA_TESTSAURUS_PLAN=1: Testsaurus job plan — phase-sequential orchestration
===== PHASE P0 start (1 job(s) in plan) =====
… Phase4 P0 API smoke …
===== PHASE P2 start (1 job(s) in plan) =====
… Phase4 P2 API follow-up …
```

Save log:

```bash
bash run-local.sh --no-build 2>&1 | tee /tmp/phase4-local-run.log
grep 'PHASE P' /tmp/phase4-local-run.log
```

### Step 5 — Negative checks

**Legacy (no marker):** temporarily remove first env line from plan YAML (`NV_QA_TESTSAURUS_PLAN`), re-run — should **not** print `PHASE P0 start`; jobs run in YAML list order only.

**Unit tests already cover** P0-fail-still-runs-P2; optional manual: inject a failing job name via broken env (heavy; skip unless needed).

---

## Tier 2 — Local runner + local Testsaurus ingest (optional)

Only if you want **localhost:3000** run UI updated after execution.

1. Create automated test run on **local** Testsaurus (`POC-1`, `POC-3`, plan `DEMO-QAX`, branch `master`).
2. In POC `.env` / generated `.env.run`:

   ```bash
   NV_QA_TESTSAURUS_API_BASE_URL=http://localhost:3001
   NV_QA_TESTSAURUS_KEY=<project-scoped API key>
   NV_QA_TESTSAURUS_TEST_RUN_ID=<local run id>
   SKIP_PHASE_D=0
   ```

3. Run `run-local.sh`; Phase D merges and POSTs ingest to **local** backend.

**Do not** point these at prod unless you intend prod ingest.

---

## Troubleshooting

| Symptom | Likely cause |
|---------|----------------|
| `Missing .env` | No `$POC_ROOT/.env` |
| `Job config not found` | `NV_QA_JOB_CONFIG` ≠ yaml stem or file not under `job_configs/` |
| No `PHASE P0` lines | Marker missing from plan env, or old `run.sh` without phased code |
| `phase` ignored | Running remote `master` runner instead of local `$RUNNER_ROOT` |
| All jobs skipped in Phase B | Tag pre-check: features missing `@POC-*` or wrong `GITHUB_REF_NAME` branch in YAML |
| `mc` / MinIO errors | Host MinIO not reachable; fix `.env` or accept failures after Phase B logs |
| Container failures | Api tests need real QA secrets; **phase order may still appear before container exit** |

---

## Comparison: local vs GHA vs prod

| | Local runner | GHA | Prod Testsaurus |
|--|--------------|-----|-----------------|
| Phased `run.sh` | Local branch | `qa-scripts` checkout `ref:` | N/A |
| Plan YAML | `job_configs/DEMO-QAX.yaml` | Inline dispatch input | Stored on run / execution snapshot |
| Ingest | Optional → localhost | `TESTSAURUS_URL` → **prod** | Receives ingest |
| Trigger from local TS UI | N/A | Run id mismatch with prod ingest | Use prod for full loop |

---

## Related files

| File | Purpose |
|------|---------|
| [`phase4-poc-job-plan.yaml`](phase4-poc-job-plan.yaml) | Plan to copy into POC |
| [`phase4-poc-runbook.md`](phase4-poc-runbook.md) | GHA / prod-oriented notes |
| [`../superpowers/plans/2026-10-02-issue-110-runner-execution-semantics.md`](../superpowers/plans/2026-10-02-issue-110-runner-execution-semantics.md) | Runner implementation phases 0–3 |
| `qa-qax-runner-scripts/run-local.sh` | Local entrypoint |
| `qa-qax-runner-scripts/lib/plan_orchestration.sh` | `run_phased()` / `run_legacy()` |

---

## Exit criteria (Tier 1 done)

- [ ] Tier 0 pytest green
- [ ] Local run log shows **P0 block before P2 block**
- [ ] Both jobs attempted (prepare + Phase C lines for each phase)
- [ ] Legacy yaml without marker does not show phase headers
- [ ] Team agrees to pin/push runner branch before prod GHA Phase 4
