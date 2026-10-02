# Phase 4 POC runbook (api mode)

Prove **phase-sequential** dispatch with a minimal **api-only** plan: one **P0** job (`POC-1`) and one **P2** job (`POC-3`). Both scenarios already exist in the POC automation repo under `tests/features/api/oc.feature`.

## Files in this folder

| File | Purpose |
|------|---------|
| [`phase4-poc-job-plan.yaml`](phase4-poc-job-plan.yaml) | Job plan for import / dispatch (`NV_QA_TESTSAURUS_PLAN=1`, `NV_QA_AUTOMATION_MODE: api`) |
| [`phase4-dummy-test-cases.feature`](phase4-dummy-test-cases.feature) | Optional Testsaurus cases (`POC-1`, `POC-3`) |

## 1. Automation repo (already there)

POC checkout (`POC_REPO_ROOT`, default `/tmp/qa-qax-automation-poc`):

- `@POC-1` — `oc.feature` line ~4 (P0 scenario)
- `@POC-3` — `oc.feature` line ~30 (P1 tag on scenario; ref id still `POC-3`)

No web/mobile jobs in this plan — **api mode only**.

## 2. Testsaurus — test cases

**Option A — seed script (localhost DB only)**

```bash
export POC_REPO_ROOT=/path/to/qa-qax-automation-poc
export DB_HOST=localhost
node backend/scripts/seed-local-poc-simulation.mjs
```

Creates `POC-1`…`POC-10`, saves `DEMO-QAX` plan, writes YAML to `$LOCAL_POC_OUTPUT_DIR/DEMO-QAX.yaml`.

**Option B — manual**

1. Project **POC** (id `5` in seed script).
2. Create or import two cases with **refIds** `POC-1` and `POC-3` (see dummy feature file).
3. Job Plans → import or paste [`phase4-poc-job-plan.yaml`](phase4-poc-job-plan.yaml) as plan key **`DEMO-QAX`**.
4. Branch **`master`** → automation mode **`api`**.

## 3. Test run

| Field | Value |
|-------|--------|
| Execution | Automated |
| Branch | `master` |
| Job plan | `DEMO-QAX` |
| Cases | `POC-1`, `POC-3` (subset) |

Dispatch sends `testsaurusTestCases=POC-1,POC-3` and inline plan YAML with the Testsaurus marker.

## 4. What to verify in GitHub Actions logs

```text
NV_QA_TESTSAURUS_PLAN=1: Testsaurus job plan — phase-sequential orchestration
===== PHASE P0 start (1 job(s) in plan) =====
… Phase4 P0 API smoke …
===== PHASE P0 complete =====   (or "finished with N failed job(s); continuing")
===== PHASE P2 start (1 job(s) in plan) =====
… Phase4 P2 API follow-up …
===== Phase D: merge reports …
```

**Order:** `PHASE P0` log lines appear **before** `PHASE P2`.

**Continue-on-failure:** if P0 job fails, P2 should **still** start (sequential phases, not fail-stop).

**Intersection:** each job runs only its case — P0 job selects `POC-1` scenario; P2 job selects `POC-3`.

## 5. Local runner

See the full checklist: [`docs/superpowers/plans/2026-10-02-issue-110-local-runner-phase4.md`](../superpowers/plans/2026-10-02-issue-110-local-runner-phase4.md).

Quick start (Tier B — phase logs):

```bash
export POC_ROOT=/tmp/qa-qax-automation-poc
cp docs/examples/phase4-poc-job-plan.yaml "$POC_ROOT/job_configs/DEMO-QAX.yaml"
export NV_QA_REPO_ROOT="$POC_ROOT"
export NV_QA_JOB_CONFIG=DEMO-QAX
export NV_QA_TESTSAURUS_TEST_CASES=POC-1,POC-3

cd /path/to/qa-qax-runner-scripts
bash run-local.sh --no-build 2>&1 | tee /tmp/phase4-local-run.log
grep 'PHASE P0 start' /tmp/phase4-local-run.log
grep 'PHASE P2 start' /tmp/phase4-local-run.log
```

`run-local.sh` defaults to `SKIP_PHASE_D=1` (no ingest). Use your **local** runner-scripts checkout, not GitHub `master`, until phased code is published.

## 6. YAML shape (quick reference)

```yaml
env:
  - NV_QA_TESTSAURUS_PLAN: "1"      # enables phased run.sh
  - NV_QA_AUTOMATION_MODE: api       # branch mode; no web/mobile jobs
branches:
  - branch_name: master
    job_configs:
      - name: Phase4 P0 API smoke
        phase: P0
        env:
          - NV_QA_TAGS: POC-1         # ∩ test run POC-1
      - name: Phase4 P2 API follow-up
        phase: P2
        env:
          - NV_QA_TAGS: POC-3         # ∩ test run POC-3
```

Do **not** add `Sorting Operator` / `POC-7` to this plan while testing **api-only** — those scenarios live under `@web` features.
