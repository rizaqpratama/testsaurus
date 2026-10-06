# Issue #110: Job routing groups (OR of AND tags)

## Goal

Replace flat job `tagIds` (implicit **any-tag match**) with **routing groups** so job routing matches legacy `NV_QA_TAGS` semantics without reintroducing marker expressions in the runner.

```text
Stored job routing     Case tags on selected tests
──────────────────     ───────────────────────────
Group 1: A ∧ B ∧ C  ─┐
Group 2: D ∧ E      ─┼→  case routes to job if ANY group is fully satisfied
Group 3: F          ─┘

Dispatch (unchanged)   Runner (unchanged)
──────────────────     ─────────────────
Selected cases    →    NV_QA_TESTSAURUS_REFS per job
∩ group match          when NV_QA_TESTSAURUS_PLAN=1
```

**Runner contract unchanged.** Testsaurus still compiles `NV_QA_TESTSAURUS_REFS` on dispatch. Legacy git YAML without the plan marker still uses `NV_QA_TAGS` expressions in the automation repo.

## Why

| Legacy pattern | Flat `tagIds` (today) | Routing groups |
|---|---|---|
| `@A and @B` | Wrong — matches `@A` alone | `[[A,B]]` |
| `@A or @B` | Correct | `[[A],[B]]` |
| `(A or B) and C` | Wrong | `[[A,C],[B,C]]` |
| `(LM and X and (Y or Z))` | Wrong | DNF: `[[LM,X,Y],[LM,X,Z]]` |

Real plans in `java.yaml` and `driver-app.yaml` (repo root samples) are dominated by **AND** and **(OR)∧required-tag** patterns. Option B covers them with a UI that stays visual — no `@` expression editor.

## Data model

### Primary field

```ts
/** Outer array = OR between groups. Inner array = AND within a group. */
routingGroups: number[][];
```

Examples:

| Intent | `routingGroups` |
|---|---|
| Single tag | `[[smokeId]]` |
| All of LM, Part2, MPS | `[[lmId, part2Id, mpsId]]` |
| Cancel or Update | `[[cancelId], [updateId]]` |
| (AutoFDM ∨ AutoMissing) ∧ SG | `[[autoFdmId, sgId], [autoMissingId, sgId]]` |

### Legacy `tagIds`

- **Read path:** if `routingGroups` is missing/empty and `tagIds` is present, migrate:
  ```ts
  tagIds: [1, 2, 3]  →  routingGroups: [[1], [2], [3]]   // preserves current ANY semantics
  tagIds: [1]          →  routingGroups: [[1]]
  ```
- **Write path:** persist `routingGroups` only; strip `tagIds` from normalized documents (same pattern as removed `testCaseIds`).
- **Do not** export `tagIds` or `routingGroups` in dispatch YAML — routing stays Testsaurus JSON-only today (exported `job_configs` only carry `env` + refs at dispatch time).

### Execution plan snapshot

Extend `ExecutionPlanJob`:

```ts
routingGroups: number[][];
routingGroupLabels: string[];   // e.g. ["LM + Part2", "Cancel + Update"]
routingTagIds?: number[];       // optional flat union for old snapshots; derive on read
routingTagNames?: string[];     // deprecate in favor of group labels; keep during transition
```

Old execution snapshots with only `routingTagIds` / `routingTagNames` should still render (treat flat ids as `[[id], [id], …]` OR groups).

## Shared logic (`shared/src/job-plan.ts`)

### New helpers

| Function | Purpose |
|---|---|
| `normalizeJobRoutingGroups(job)` | `routingGroups` ← migrate from legacy `tagIds` |
| `caseMatchesRoutingGroups(groups, caseTagIds)` | true when any group ⊆ case tags |
| `flattenRoutingGroupTagIds(groups)` | union of all tag ids (search/display) |
| `formatRoutingGroupLabels(groups, tagNameById)` | human summary for UI |
| `validateRoutingGroups(groups)` | structural checks (non-empty groups, positive ints, no dupes within group) |

### Replace call sites

| Current | New |
|---|---|
| `tagsIntersect(jobTagIds, row.tagIds)` | `caseMatchesRoutingGroups(groups, row.tagIds)` |
| `compileJobPlanRefsForJob(jobTagIds, …)` | `compileJobPlanRefsForJob(routingGroups, …)` |
| `buildPlanRoutingIndex` tag-index map | Job list with `routingGroups`; evaluate groups in `planRoutesForCase` |

**Important behavior fix:** `planRoutesForCase` must use full group matching. Today a job with tags `[LM, Part2]` badges a case that only has `LM`; after this change it must not.

### `sanitizeJobPlanDocument`

- Normalize each job through `normalizeJobRoutingGroups`.
- Omit `tagIds` from output.
- Keep stripping `NV_QA_TAGS` from env.

## Backend

### DTO (`backend/src/project-job-plans/dto/job-plan.dto.ts`)

- Add `routingGroups: number[][]` on `JobPlanJobDto` with `@IsArray`, nested `@IsInt` validation.
- Remove or stop accepting bare `tagIds` on write (still tolerate on read via normalize).

### Serializer (`job-plan.serializer.ts`)

- `parseRoutingGroups(raw)` — validate shape; reject empty job (when `requireJobTags`).
- `parseJob` — read `routingGroups` / `routing_groups`; fall back to `tagIds` → OR groups.
- `validateJobPlanDocument` — every tag id in every group must exist in project tag set.
- Update error copy: *"Job {name} needs at least one routing group with tags"*.

### Service (`project-job-plans.service.ts`)

- `normalizeDocument` — run shared normalize + strip legacy `tagIds`.

### Test runs (`test-runs.service.ts`)

- Dispatch ref compilation: pass `normalizeJobRoutingGroups(job).routingGroups` into `compileJobPlanRefsForJob`.
- Execution plan enrichment: pass groups into `buildExecutionPlanSummary`.

### Tests

- `job-plan.dto.spec.ts` — round-trip `routingGroups`.
- `job-plan.serializer.spec.ts` — legacy `tagIds` import → groups; validation errors.
- `shared/src/job-plan-execution-plan.test.ts` — AND/OR/group cases (see Verification).

## Frontend

### Job Plans editor (`ProjectJobPlansSettings.tsx`)

Replace flat `TagSelector` block with **RoutingGroupsEditor**:

```text
Route when the case has:

  Group 1   [LM ×] [Part2 ×] [MPS ×]     [Remove group]
            ───────── OR ─────────
  Group 2   [Cancel ×]                    [Remove group]

  [+ Add alternate group]
```

Rules:

- New job default: one empty group (user adds tags) or `[[]]` blocked on save.
- Within group: reuse `TagSelector` (multi-select, same tag chips).
- Between groups: visual **OR** divider (design tokens from `DESIGN.md`).
- Job variables summary subtitle: `formatRoutingGroupLabels` instead of comma list.
- Validation: at least one group with ≥1 tag; mirror backend errors.
- Help copy: *"Each group requires all of its tags. The job matches when any group matches."*

Extract `RoutingGroupsEditor` to `frontend/src/components/projects/RoutingGroupsEditor.tsx` if the job card grows too large.

### Execution plan (`ExecutionPlanPanel.tsx`)

Replace:

```text
Tags: smoke, follow-up
```

With:

```text
Routes: smoke + follow-up
   or: cancel + update
```

Use `routingGroupLabels` from summary. Fall back to legacy `routingTagNames` for old snapshots.

### Test run picker (`TestCaseSelector.tsx`, `TestCaseSelectionExplorer.tsx`)

- No structural change if `planRoutesForCase` is fixed in shared.
- Update opaque-routing copy if it mentions "shared tags" — say "matching routing groups" instead.

### Preview helper (`frontend/src/lib/job-plan-preview.ts`)

- Pass `routingGroups` into `compileJobPlanRefsForJob` and `buildExecutionPlanSummary`.

### Frontend tests

- `ExecutionPlanPanel.test.tsx` — group labels rendering.
- `job-plan-preview.test.ts` — AND group only compiles cases with all tags.
- Optional: `RoutingGroupsEditor.test.tsx` — add/remove group, OR divider present.

## Docs

- `docs/ci/github-workflow.md` — Job routing section:
  - Replace "cases sharing the job's tags" with group semantics.
  - Example: `(AutoFDM or AutoMissing) and SG` → two groups.
- Link this plan from the Job Plans section or `docs/backend/modules/test-runs.md`.

## Optional follow-up (out of scope v1)

| Item | Notes |
|---|---|
| Import `NV_QA_TAGS` → `routingGroups` | Best-effort parser + DNF expander on YAML import; user still edits in UI |
| Round-trip `routing_groups` in exported YAML | Not required while routing is JSON-only |
| Overlap warnings | Case matching two jobs in same phase is valid (same as legacy overlapping tags) |
| Expression tree / text mode | Only if groups prove insufficient |

## Migration (stored JSONB plans)

No SQL migration.

| Stored shape | On read |
|---|---|
| `{ tagIds: [1,2,3] }` | `{ routingGroups: [[1],[2],[3]] }` |
| `{ tagIds: [1] }` | `{ routingGroups: [[1]] }` |
| `{ routingGroups: [[1,2]] }` | unchanged |
| Execution snapshots with `routingTagIds` only | derive OR groups for display |

First save after deploy writes canonical `routingGroups` only.

## Out of scope

- Runner / `resolve_test_selection.py` changes.
- Reintroducing `NV_QA_TAGS` on saved Testsaurus plans.
- Compound Testsaurus tags as a substitute for groups.
- Auto-splitting overlapping jobs or enforcing one-job-per-case.

## Implementation order

1. **Shared** — types, normalize, match, format, compile, routing index, tests.
2. **Backend** — DTO, serializer, service normalize, dispatch wiring, tests.
3. **Frontend** — `RoutingGroupsEditor`, job plan save/load, execution plan labels, preview tests.
4. **Docs** — workflow doc + this plan linked.

Build shared before backend/frontend (`npm run build` in workspace order).

## Verification

### Shared unit tests (add to `job-plan-execution-plan.test.ts`)

1. **AND group:** job `[[1,2]]`, case tags `[1]` → no route; `[1,2]` → routes.
2. **OR groups:** job `[[1],[2]]`, case `[1]` → routes; case `[3]` → no route.
3. **Mixed:** job `[[10,20],[10,30]]` ( `(A∨B)∧C` style with shared C=10), verify four combinations.
4. **Legacy migrate:** `tagIds: [1,2]` → groups `[[1],[2]]`, case `[1]` routes.
5. **Compile refs:** selected executables filtered by group match, not flat intersect.
6. **Routing index:** multi-tag AND job does not badge partial-tag cases.

### Manual / integration

1. **driver-app pattern:** Job with groups `[[LM, VanInbound, MPS, Part2]]` — picker shows route only when case has all four tags; dispatch refs exclude partial matches.
2. **java OR chain:** Job `[[t1],[t2],[t3],…]` — same behavior as old flat OR list.
3. **java mixed:** `[[autoFdm, sg],[autoMissing, sg]]` — case with `autoFdm+sg` routes; `autoFdm` alone does not.
4. **Legacy plan load:** Existing plan with `tagIds: [1,2]` still routes cases with either tag until user re-saves as explicit groups.
5. **Save round-trip:** `routingGroups` survives reload; `tagIds` not persisted.
6. **Execution snapshot:** Dispatched build shows group labels + compiled counts.

### Commands

```bash
npm run test --workspace=@testsaurus/shared
npm run test:backend -- job-plan
npm run typecheck
```

## Team alignment (one paragraph)

Job routing moves from a flat tag pick list (accidental OR) to **OR groups of AND tags**, matching how legacy `NV_QA_TAGS` actually partitioned scenarios. The runner still receives compiled ref lists for Testsaurus plans; this work only fixes which cases Testsaurus assigns to each job and makes that logic visible in Job Plans, the execution plan panel, and the test-run case picker.

**Follow-up:** effective-route preview and redundant-group warnings — `docs/superpowers/plans/2026-10-06-issue-110-routing-groups-ux-preview.md`.
