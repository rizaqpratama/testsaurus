# Issue #110: Job Plans UI simplification — remove assignment duplication

## Goal

Keep **legacy runner behavior unchanged** while moving job configs from git (`job_configs/*.yaml`) into Testsaurus. Remove the duplicate “assign test cases to jobs” UX from Job Plans so the product matches how CI already works:

```text
Job config  →  per-job NV_QA_TAGS     (job bucket / routing)
Test run    →  testsaurusTestCases    (this build’s scope)
Runner      →  intersection of both   (unchanged)
```

#110 adds **where** the YAML lives (Testsaurus dispatch + optional phase sequencing). It does **not** introduce a third selection layer.

## Principles

1. **Runner contract unchanged.** Dispatched YAML still uses `job_configs` shape: plan `env`, branches, jobs with `NV_QA_TAGS`, `NV_QA_PRIORITY`, `NV_QA_AUTOMATION_MODE`, etc.
2. **Legacy tag expressions stay valid.** Values like `oc and api`, `sorting and web`, or mixed expressions remain first-class in job `env`. No forced migration to ref-id-only assignments.
3. **Test run stays scope source of truth.** Automated runs continue to require configured cases; dispatch sends `testsaurusTestCases`. Job plan does not auto-fill or override that list.
4. **Job plan = routing only.** Phases, queues, per-job mode overrides, and `NV_QA_TAGS` env rows define *how* jobs partition scenarios—not *which build* runs a smoke subset.

## What stays (in scope for #110)

| Area | Keep |
|---|---|
| Project settings → Job Plans | Plan key, import/export YAML, branches, phases, jobs, queue, automation mode |
| Job env editor | `NV_QA_TAGS`, `NV_SYSTEM_ID`, `NV_QA_TEST_DATA`, custom keys |
| Plan env editor | `NV_QA_PRIORITY`, `NV_QA_PARALLEL`, default `NV_QA_AUTOMATION_MODE`, etc. |
| Test run automation config | Case selector, job plan picker, branch/workflow/commit |
| Dispatch | `testsaurusJobConfig` + `testsaurusJobConfigKey` + `testsaurusTestCases` |
| Export marker | `NV_QA_TESTSAURUS_PLAN=1` on serialized YAML (stripped on import) |
| Backend validation | Job must have non-empty `NV_QA_TAGS` (or legacy equivalent via env) |

## What to remove (duplication)

| Area | Remove | Why |
|---|---|---|
| Job Plans **Suite** selector | UI + suite folder fetch | Only existed to feed case assignment picker |
| Job Plans **Test cases** list + “Assign a test case” | UI | Duplicates `NV_QA_TAGS`; hides env row when assignments exist |
| `JobPlanJob.testCaseIds` | Shared type + stored JSON | UI-only mirror of `NV_QA_TAGS`; not in exported YAML today |
| `linkImportedAssignments()` | Backend serializer | Auto-linked ref-id tokens → `testCaseIds` for picker |
| `applyAssignmentTags()` | Backend serializer | Wrote picker state back to `NV_QA_TAGS` on save |
| Cross-job “one case per job” validation on `testCaseIds` | Backend + frontend | Runner does not enforce this; legacy plans can overlap tags by design |
| `prepareDocument()` test-case DB lookup | Service | No longer needed without assignment sync |

After removal, **one editor per job bucket**: the `NV_QA_TAGS` env row (typed manually, imported from legacy YAML, or pasted as ref-id expression e.g. `POC-1 or POC-7`).

## User-facing copy (target)

**Job Plans job section**

- Replace “Assign this suite’s test cases into jobs…” with guidance such as:
  - *“Set `NV_QA_TAGS` per job (legacy BDD tags or ref ids). Test run case selection defines which cases this build runs; the runner intersects both.”*
- Show `NV_QA_TAGS` in the env table always (stop hiding it when assignments exist).
- Suggest default new job env: `NV_SYSTEM_ID` + empty or placeholder `NV_QA_TAGS` row.

**Test run automation config**

- No structural change. Optional one-line hint when a job plan is selected: *“Selected cases filter the plan; each job still routes via its `NV_QA_TAGS`.”*

## Implementation plan

### 1. Shared types (`shared/src/job-plan.ts`)

- Remove `testCaseIds?: number[]` from `JobPlanJob`.
- Update JSDoc on job env: `NV_QA_TAGS` is the sole job-bucket field (legacy BDD or ref-id expression).

### 2. Backend serializer (`backend/src/project-job-plans/job-plan.serializer.ts`)

- Delete `linkImportedAssignments`, `applyAssignmentTags`, `AssignmentCase`, `tagExpressionTokens` (if unused elsewhere).
- Simplify `jobHasWork(job)` → non-empty `NV_QA_TAGS` env value only.
- Simplify `validateJobPlanDocument` error: *“Job {name} needs NV_QA_TAGS”* (drop “assigned test cases or”).
- Remove `testCaseIds` handling from validation and `normalizeDocument` in service.
- Update `job-plan.serializer.spec.ts`: drop assignment/link tests; keep import/export/legacy tag tests.

### 3. Backend service (`backend/src/project-job-plans/project-job-plans.service.ts`)

- `prepareDocument()`: normalize + validate only; remove `TestCase` repository dependency if no longer used.
- `project-job-plans.module.ts`: drop `TestCase` import from module providers if unused.

### 4. Frontend (`frontend/src/components/projects/ProjectJobPlansSettings.tsx`)

- Remove: suite state, folder tree fetch, `AssignableCase`, `assignJob`, test case list UI, taken-case tracking, `assignmentProblems` for duplicate case IDs.
- Remove: hiding `NV_QA_TAGS` from env when assignments present.
- Keep: branch/phase/job editors, env rows, import dialog, plan CRUD.
- Validation: each job must have `NV_QA_TAGS` with non-empty value (client-side mirror of backend).
- On load of legacy stored documents that still contain `testCaseIds` in JSON: strip field client-side (or backend normalize strips it).

### 5. Docs

- `docs/ci/github-workflow.md` — Job plans section: remove “assigned test cases become NV_QA_TAGS”; state explicitly that assignments are edited via `NV_QA_TAGS` env and test run owns scope.
- Optional: link this plan from `docs/backend/modules/test-runs.md` or a short Job Plans note under projects docs.

### 6. Seed / local scripts

- `backend/scripts/seed-local-poc-simulation.mjs`: write `NV_QA_TAGS` directly on jobs; remove `testCaseIds` / assignment helper if present.

### 7. Data migration (stored plans)

- **No SQL migration required** — `document` is JSONB; old rows may contain `testCaseIds`.
- On save or `prepareDocument`, strip unknown `testCaseIds` from jobs. If a plan had assignments but env `NV_QA_TAGS` was hidden/synced, re-save after deploy ensures YAML still has tags (plans saved under current UI already sync tags into env).

## Out of scope (explicit non-goals)

- Changing runner `resolve_test_selection.py` or intersection logic.
- Plan-first dispatch (empty `testsaurusTestCases` / auto-derive scope from plan).
- Removing test run case selector.
- Forcing ref-id-only `NV_QA_TAGS` or sunsetting `oc and api`.
- Git fallback removal (`vars.NV_QA_JOB_CONFIG` when no plan on run).

## Verification

1. **Legacy import:** Import `DEMO-QAX.yaml` with `NV_QA_TAGS: oc and api` — jobs show tags in env; no empty “Test cases” section.
2. **Ref-id env:** Job with `NV_QA_TAGS: POC-1 or POC-7` exports YAML identical to git shape (no extra fields).
3. **Dispatch:** Automated run with plan + selected cases sends both `testsaurusJobConfig` and `testsaurusTestCases`; execution snapshot stores YAML.
4. **Runner (POC):** `POC-1` in test run + `oc and api` job → intersection still works when features carry both tag sets.
5. **Tests:** `npm run test:backend -- job-plan.serializer`; frontend typecheck; adjust any E2E if added later.
6. **Search:** No remaining `testCaseIds` / `linkImportedAssignments` / `applyAssignmentTags` except migration notes in this doc.

## Team alignment (one paragraph)

We are **not** changing how QA automation selects scenarios. Job configs move from the repo into Testsaurus for editing and dispatch, but each job still routes via **`NV_QA_TAGS`**, and each test run still declares **`testsaurusTestCases`**. The Job Plans case picker duplicated the env field and implied plan-owned scope; removing it aligns the UI with the runner we already have in production.
