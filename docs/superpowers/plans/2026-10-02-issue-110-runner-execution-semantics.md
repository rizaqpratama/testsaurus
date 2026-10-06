# Issue #110: Runner execution semantics (automation repo)

## Goal

Close the gap between **Configuration Transport** (done in Testsaurus) and **Execution Semantics** (runner work). Testsaurus already dispatches inline job-plan YAML with `NV_QA_TESTSAURUS_PLAN=1`. The automation repo must **run jobs by phase** (`P0` → `P4`, then extras) when that marker is present — not in YAML list order as today.

```text
Testsaurus (done)          Automation repo (this plan)
─────────────────          ───────────────────────────
Job Plans UI        →      job_configs/${key}.yaml  (workflow write step)
serialize YAML      →      write_ci_dotenv.py       (merge plan + workflow env)
dispatch inputs     →      run.sh                   (phase-gated loop when marker present)
testsaurusTestCases →      resolve_test_selection   (intersection — unchanged)
execution snapshot  ←      JUnit + ingest           (unchanged)
```

**Selection model stays:**

```text
Job NV_QA_TAGS  ∩  test run testsaurusTestCases  →  scenarios per job
```

This plan does **not** reintroduce Testsaurus-side case-to-job assignment.

---

## What Testsaurus already guarantees

| Deliverable | Where |
|---|---|
| Plan stored as JSON; exported as `job_configs` YAML | `backend/src/project-job-plans/` |
| `NV_QA_TESTSAURUS_PLAN=1` on every serialized dispatch YAML | `serializeJobPlanYaml` |
| Marker stripped on import back into Testsaurus | `importJobPlanYaml` |
| Inline dispatch + filename stem | `testsaurusJobConfig`, `testsaurusJobConfigKey` |
| Run snapshot for re-run | `TestRunExecution.jobPlanYaml`, `jobPlanKey` |
| Workflow contract + example | `docs/ci/github-workflow.md`, `docs/examples/github-run-test.yml` |
| One automation mode per git branch in the editor | `JobPlanBranch.automationMode` |

Testsaurus docs already describe target runner behavior when the marker is present (`docs/ci/github-workflow.md` § Job plans). This plan implements that description in the **automation repo**.

---

## Baseline (today’s runner)

Confirmed in **`qa-qax-runner-scripts`** (`run.sh`, `parse_job_config.py`, `prepare_job_env.py`):

1. `write_ci_dotenv.py` / `parse_job_config.py` load `job_configs/${NV_QA_JOB_CONFIG}.yaml`, merge plan env + active branch jobs.
2. **`phase` is parsed into JSON but not used for execution.** `run.sh` prepares and runs jobs in **YAML list order** only — all jobs share one Phase C pool.
3. Parallelism is capped by **`MAX_PARALLEL`** (CI `.env` / workflow; default `1`). Plan YAML may carry `NV_QA_PARALLEL` for documentation; it does not drive the shell job pool today.
4. `resolve_test_selection.py` intersects job `NV_QA_TAGS` with **`NV_QA_TESTSAURUS_TEST_CASES`** (comma-separated case tags). Omitted or empty env is a no-op.
5. **`NV_QA_PRIORITY`** is merged into every job’s tag expression as `(NV_QA_TAGS) and (NV_QA_PRIORITY)` — it filters **scenarios**, not which jobs launch.
6. **Phase D always runs** after Phase C (unless `SKIP_PHASE_D=1`): merge JUnit → MinIO upload → Testsaurus ingest. **`run.sh` then exits non-zero** if any job failed. Failed jobs’ reports are still merged and ingested before the exit.
7. Legacy git-backed YAML without `NV_QA_TESTSAURUS_PLAN` keeps this path **byte-for-byte in behavior**.

**Product gap:** Testsaurus authors jobs by **phase** (`P0`–`P4`); the runner ignores phase for ordering. **Issue #110 requires phase-sequential execution when the marker is present** — not YAML list order.

**Non-goals for baseline preservation:** do not change tag intersection rules, ref-id handling, JUnit `tcRefId` emission, or `NV_QA_PRIORITY` semantics.

---

## Target execution semantics

From issue #110 and Testsaurus docs — implement when **`NV_QA_TESTSAURUS_PLAN=1`** is in the merged plan env after `write_ci_dotenv.py`:

| Rule | Behavior |
|---|---|
| Phase order | Run phases sequentially: `P0` → `P1` → `P2` → `P3` → `P4`, then any other phase labels in **first-seen file order** |
| Phase gate | Start phase *N+1* only after phase *N* **finishes** (success or failure). Do **not** skip later phases when an earlier phase has failures. |
| Jobs within a phase | Eligible to run in parallel, capped by existing **`MAX_PARALLEL`** semantics (unchanged) |
| Failure + ingest | All phases run in order; **one Phase D** at the end merges/ingests every completed job; script exits non-zero if **any** job failed |
| `NV_QA_PRIORITY` | **Unchanged** — plan env merges into each job’s tag expression; does not filter which jobs run |
| Branch selection | Unchanged: match `GITHUB_REF_NAME` to `branch_name`, fall back to `master` jobs |
| Automation mode | Unchanged: plan env default; per-job override when branch mode differs (YAML shape Testsaurus emits) |
| `queue` field | **Out of scope v1** — continue to store/round-trip in Testsaurus; runner ignores (documented) |
| No marker | Legacy single-loop `run.sh` exactly as today |

**Explicit policy for empty work:**

| Case | Policy |
|---|---|
| Phase with zero jobs after branch filter | Skip phase |
| Job with empty intersection (no scenarios) | Skip job with log line; do not fail the phase unless all jobs skipped |
| Branch with zero jobs | Fail fast with clear error before pytest |

---

## Automation repo — files to touch

Repo: **`qa-qax-runner-scripts`** (canonical orchestration) first, validated against **`qa-qax-automation-poc---py`**, then port/sync to **`qa-driver-app---py`** (production scale).

| File | Change |
|---|---|
| `run.sh` | Detect marker; outer phase loop; inner parallel job loop per phase |
| `write_ci_dotenv.py` | Ensure `NV_QA_TESTSAURUS_PLAN` survives merge into env seen by `run.sh` (verify only unless dropped today) |
| `resolve_test_selection.py` | **No logic change** — add tests only if phase wiring needs fixtures |
| `.github/workflows/run-test.yml` | Already aligned in Testsaurus `docs/examples/github-run-test.yml`; sync if POC workflow lags |
| `job_configs/*.yaml` (samples) | Optional: add one small plan with `P0` + `P2` jobs for local/CI proof |

---

## Implementation plan

### Phase 0 — Discovery (complete)

| Question | Answer |
|---|---|
| Does `run.sh` honor `phase` today? | **No.** Parsed only; jobs run in YAML list order in one parallel batch. **Implement phase-sequential execution** when `NV_QA_TESTSAURUS_PLAN=1`. |
| Fail + ingest? | **Yes ingest, yes continue phases.** Run every phase in order; one Phase D at the end; exit non-zero if any job failed. |
| `NV_QA_PRIORITY`? | **Leave as-is.** Tag-expression `AND` on scenarios per job; not a job filter. |
| Parallelism env | **`MAX_PARALLEL`** drives the job pool. Test-run scope env is **`NV_QA_TESTSAURUS_TEST_CASES`**. |

- [x] Read `run.sh` job loop — background job pool with `wait -n`, cap `MAX_PARALLEL`.
- [x] Confirm env var names (see table).
- [x] Trace phase labels — stored in JSON, ignored by orchestration.
- [x] Document one-line “before vs phased” behavior in **`qa-qax-runner-scripts` README** (Phase 1).

**Exit:** decisions recorded here; automation repo README updated when Phase 1 lands.

### Phase 1 — Marker detection (complete)

- [x] Read marker from parsed plan env (`plan_env.NV_QA_TESTSAURUS_PLAN`) after `parse_job_config.py`.
- [x] Branch in `run.sh`: marker absent → `run_legacy()`; marker present → `run_phased()` (delegates to legacy until Phase 2).
- [x] Document legacy vs Testsaurus plan mode in **`qa-qax-runner-scripts` README**.

**Exit:** legacy plans unchanged; marker path reachable with log line until Phase 2 implements phase buckets.

### Phase 2 — Phase-sequential orchestration (complete)

Core deliverable for #110: **replace YAML-order batching with phase-gated batches** when the marker is present.

- [x] Parse active branch’s `job_configs` list (same source `run.sh` uses today).
- [x] Bucket jobs by `phase` (default `P2`) — `parse_job_config.list_phase_batches`.
- [x] Sort phase buckets: known `P0`–`P4` first, then stable order of first appearance for extras.
- [x] For each phase in order: Phase B prep → Phase C parallel → gate on failures → Phase D on stop or success.
- [x] Logging: `PHASE P0 start`, `PHASE P0 complete`, etc.
- [x] Orchestration extracted to **`qa-qax-runner-scripts/lib/plan_orchestration.sh`**.

**Exit:** POC plan with `P0` then `P2` jobs runs **P0 first** — not concurrently as legacy.

### Phase 3 — Tests & fixtures (complete)

- [x] Pytest harness with mocked prepare/run/Phase D (`test_plan_orchestration.py`).
- [x] Phase ordering: YAML lists P2 then P0 → execution runs P0 first when marker present.
- [x] Legacy regression: without marker, YAML list order preserved.
- [x] Failure case: P0 job fails → P2 still runs; exit non-zero after all phases.
- [x] Intersection regression: `POC-1 or POC-7` job + test run `POC-1` → one scenario (`test_resolve_test_selection.py`).

**Exit:** `uv run pytest test_plan_orchestration.py test_parse_job_config.py` green (14 tests).

### Phase 4 — POC end-to-end with Testsaurus (0.5 day)

**Dev E2E path:** Testsaurus dev + POC branch `feat/testsaurus-job-config` (runner pinned to `feat/testsaurus-plan-phases`). Example plan: [`phase4-poc-job-plan.yaml`](../../examples/phase4-poc-job-plan.yaml).

Use a manual plan in Testsaurus UI (import key **`TESTSAURUS-PLAN-POC`** from [`phase4-poc-job-plan.yaml`](../../examples/phase4-poc-job-plan.yaml) or the POC repo file):

- [ ] Plan on project with `P0` + `P2` jobs, distinct `NV_QA_TAGS`.
- [ ] Test run selects cases spanning both jobs.
- [ ] Dispatch from Testsaurus → GHA → runner; confirm phase order in logs.
- [ ] Re-run build uses execution snapshot YAML (Testsaurus) — runner still phases correctly.

**Exit:** demo recorded or noted in issue #110.

### Phase 5 — Production port (1 day)

- [ ] Port `run.sh` changes to `qa-driver-app---py`.
- [ ] Smoke with a real plan (e.g. `QALM-RDLP2E` subset) — marker off by default on old YAML until re-exported from Testsaurus.
- [ ] Coordinate rollout: plans re-saved/dispatched from Testsaurus pick up marker automatically.

---

## Verification checklist

| # | Scenario | Expected |
|---|---|---|
| 1 | Legacy git YAML, no marker | Same as today |
| 2 | Testsaurus dispatch YAML with marker, single phase | Same as today (one phase) |
| 3 | Marker, `P0` job + `P2` job, both have work | `P0` completes before `P2` starts |
| 4 | Marker, `P0` fails | `P2` still runs after `P0`; Phase D ingests all JUnit; exit non-zero |
| 5 | Marker, job intersection empty | Job skipped; phase succeeds if another job runs |
| 6 | `testsaurusTestCases` filter | Still limits scenarios inside each job |
| 7 | Re-run from Testsaurus snapshot | Same YAML → same phase behavior |

---

## Out of scope (v1)

- **`queue` ordering** inside a phase (Testsaurus stores it; runner ignores — revisit in v2 if product needs it).
- **JSON job-plan transport** (Testsaurus sends YAML only).
- **Plan-first dispatch** (empty `testsaurusTestCases`).
- **Changing `resolve_test_selection.py` intersection math**.
- **Per-job automation mode** in the runner (Testsaurus already normalizes to branch-level mode in stored JSON; YAML export may repeat mode on jobs when branch ≠ plan default — runner treats as today).
- **Testsaurus code changes** unless discovery finds a dispatch bug (unlikely).

---

## Rollout & compatibility

1. **Opt-in via marker** — only YAML written by Testsaurus (or manually tagged) uses phased `run.sh`. Committed legacy configs unchanged until edited.
2. **Docs single source** — keep `docs/ci/github-workflow.md` in Testsaurus aligned with automation repo README; link this plan from `docs/backend/modules/test-runs.md`.
3. **Issue tracking** — open sub-issues in automation repo per phase; link to Testsaurus #110.

---

## Phase 0 decisions (locked)

1. **Phase execution, not YAML order** — when `NV_QA_TESTSAURUS_PLAN=1`, run `P0` → … → `P4` (then extras) sequentially; parallel only **within** a phase. Legacy path without marker stays YAML-order single batch.
2. **Failure + ingest** — run all phases in order; one Phase D at the end; non-zero exit if any job failed anywhere.
3. **`NV_QA_PRIORITY`** — unchanged; scenario tag `AND`, not job selection.
4. **Parallelism** — preserve existing `MAX_PARALLEL` background-job pool; do not invent a new mechanism.

---

## Team alignment

Testsaurus owns **authoring, validation, transport, and audit snapshot**. The automation repo owns **how and when jobs run** once YAML lands on disk. **Phase-sequential orchestration** (not YAML list order) is the main missing piece for issue #110 **Execution Semantics**; selection stays **NV_QA_TAGS ∩ test run cases** end-to-end.
