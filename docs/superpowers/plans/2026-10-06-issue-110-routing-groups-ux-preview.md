# Issue #110: Routing groups UX — effective preview and redundancy warnings

## Goal

Close the **authoring UX gap** after routing groups shipped: users can build valid but confusing configs (e.g. `(HighPriority ∧ LowPriority) ∨ LowPriority`, which is just `LowPriority`) without understanding AND vs OR or redundant groups.

```text
Today                         Target
─────                         ──────
Static help sentence    →     Live “Effective routes” line
Comma / or list preview →     Same canonical summary everywhere
No feedback on mistakes   →     Non-blocking warnings (redundant group, …)
Block shared tags         ✗     Never — breaks (A ∨ B) ∧ C
Auto-rewrite on save      ✗     v2 optional; v1 preview + warn only
```

**Runner contract unchanged.** Preview and warnings are editor-only; stored `routingGroups` and dispatch ref compilation stay as authored unless the user edits.

## Problem (concrete)

| User intent | Mistake in UI | Effective logic |
|---|---|---|
| High **or** Low priority | Both tags in **one** group | `H ∧ L` (usually matches nothing) |
| `(H ∨ L) ∧ L` | Group 1: `H+L`, Group 2: `L` | **`L` only** — Group 1 is redundant |
| `(AutoFDM ∨ AutoMissing) ∧ SG` | `AutoFDM+SG` or `AutoMissing+SG` | **Correct** — `SG` in both groups is intentional |

**Do not** forbid the same tag in multiple groups. That pattern is required for shared required tags (country, system, etc.).

## Scope

### In scope (v1)

1. **Effective routes preview** — canonical human-readable summary under each job’s routing editor (and reuse in job env summary + execution plan where helpful).
2. **Redundant-group warnings** — detect groups whose matches are already covered by another group; show non-blocking notice with suggested simplification.
3. **Shared logic** — one implementation in `shared/` used by Job Plans UI and tests (same rules as dispatch matching).
4. **Docs** — short Job Plans authoring note + link from routing-groups plan.

### Out of scope (v1)

| Item | Reason |
|---|---|
| Forbid duplicate tags across groups | Breaks `(A ∨ B) ∧ C` |
| Auto-remove redundant groups on save | Surprising without explicit user action |
| Full boolean expression editor | Groups UI is the product surface |
| Project-wide “no case has both tags” warning | Needs test-case scan API — **v1.1** candidate |
| Backend validation of redundancy | Authoring hint only; redundant groups are valid at dispatch |

## Shared logic (`shared/src/job-plan.ts`)

Add pure helpers (no DB). Reuse existing `formatRoutingGroupLabels`, `normalizeJobRoutingGroups`, `jobHasRoutingGroups`.

### 1. Group match (set notation)

A case with tag set `T` matches group `G` iff **every** tag in `G` is in `T` (`G ⊆ T`).

Already implemented as `caseMatchesRoutingGroups([[...G]], [...T])`.

### 2. Redundant group detection

Group `G_i` is **redundant** in a job’s group list if there exists another group `G_j` (j ≠ i) such that **`G_i` is a strict superset of `G_j`** as tag-id sets:

```text
tags(G_j) ⊂ tags(G_i)   (proper subset)
```

Then every case matching `G_i` also matches `G_j`, so `G_i` adds no routes.

Also flag **duplicate groups** (identical tag sets): keep one; mark extras redundant.

| Groups | Redundant | Why |
|---|---|---|
| `[L]`, `[H,L]` | `[H,L]` | `{L} ⊂ {H,L}` |
| `[H,L]`, `[L]` | `[H,L]` | same |
| `[A,C]`, `[B,C]` | none | neither ⊂ other |
| `[SG, AutoFDM]`, `[SG, AutoMissing]` | none | shared `SG` is not redundancy |
| `[L]`, `[L]` | second `[L]` | duplicate |

Export:

```ts
export interface RoutingGroupIssue {
  kind: 'redundant-group';
  groupIndex: number;
  coveredByGroupIndex: number;
}

export function analyzeRoutingGroups(groups: number[][]): RoutingGroupIssue[];

/** Subset-minimal groups after removing strict-superset redundancies (one per duplicate set). */
export function simplifyRoutingGroups(groups: number[][]): number[][];

export function formatEffectiveRoutingSummary(
  groups: number[][],
  tagNameById?: Record<number, string>,
): string;
```

**Effective summary:** run `simplifyRoutingGroups`, then `formatRoutingGroupLabels`, joined with ` or ` — e.g. `LowPriority` or `(AutoFDM + SG) or (AutoMissing + SG)`.

**Important:** Simplification is for **display and warnings only** in v1; do not persist unless user clicks a future “Simplify” action (v2).

### Tests (`shared/src/job-plan-routing-ux.test.ts` or extend execution-plan test file)

1. `[H,L]` + `[L]` → effective `LowPriority`; redundant index 0 covered by 1 (or superset rule: group 0 redundant).
2. `[A,C]` + `[B,C]` → two labels; no issues.
3. Duplicate `[L],[L]` → one issue; effective `LowPriority`.
4. Empty / single group — no false positives.
5. `formatEffectiveRoutingSummary` uses tag names from map.

## Frontend

### `RoutingGroupsEditor.tsx`

Add below existing help text:

```text
Effective routes: LowPriority
```

- Compute via shared `formatEffectiveRoutingSummary(normalizeGroups, tagNameById)`.
- Style: `text-xs text-[var(--muted-foreground)]`, label **Effective routes:** with semibold value (design tokens only).

**Warnings block** (non-blocking, not `role="alert"` unless paired with save errors):

```text
Group 1 is redundant — every case it matches is already covered by Group 2 (LowPriority).
```

- Map `analyzeRoutingGroups` results to copy; one line per issue.
- Use muted warning surface: `bg-[var(--canvas-soft)]` or subtle border — **not** destructive red (not a save blocker).

Optional v1.1 button (defer unless quick):

```text
[Use simplified groups]   // applies simplifyRoutingGroups via onChange — explicit opt-in
```

### `ProjectJobPlansSettings.tsx`

- Pass `tagNameById` into `RoutingGroupsEditor` (already available on job card).
- Job variables `<summary>` subtitle: use **`formatEffectiveRoutingSummary`** instead of raw `routingGroupsPreview` (or alias preview helper to shared function and delete duplicate in editor file).
- **Do not** add redundant-group checks to save validation — save stays allowed.

### `ExecutionPlanPanel.tsx`

Optional polish: when snapshotted job has redundant groups in stored JSON, show **effective** summary (same helper) so dispatched plans match editor language. Low priority if snapshot already stores simplified authoring.

### Consolidate preview helpers

- Move `routingGroupsPreview` logic to shared `formatEffectiveRoutingSummary` (or thin wrapper).
- Remove duplicate string builder from `RoutingGroupsEditor.tsx` if redundant.

### Frontend tests

- `RoutingGroupsEditor.test.tsx` (new): renders effective line; shows redundancy warning for `[H,L]` + `[L]` mock groups.
- Update any snapshot tests expecting old comma-only subtitle.

## Docs

### `docs/ci/github-workflow.md` (Job plans section)

Add 3–4 bullets:

- Within-group = AND; between-group = OR.
- Same tag in multiple groups is normal for `(A or B) and C`.
- Editor shows **Effective routes** after simplification; redundant groups are warned, not blocked.

### Link

- From `docs/superpowers/plans/2026-10-06-issue-110-routing-groups-and-or.md` → this plan.

## v1.1 follow-up (optional, separate PR)

**Unlikely AND warning** when no project test case carries all tags in a group:

- Job Plans page already loads project tags; add lightweight endpoint or reuse test-case list with tags only (`GET .../test-cases?fields=tags` or client cache from tree).
- Warning: *“No test cases in this project have both HighPriority and LowPriority.”*
- Still non-blocking.

**Explicit simplify action**

- Button applies `simplifyRoutingGroups` to `routingGroups` on user click.
- Toast: *“Removed 1 redundant group.”*

## Implementation order

1. **Shared** — `analyzeRoutingGroups`, `simplifyRoutingGroups`, `formatEffectiveRoutingSummary`, tests.
2. **Frontend** — wire editor preview + warnings; unify summary helpers; tests.
3. **Docs** — workflow + plan cross-link.

No backend or DTO changes required for v1.

## Verification

### Manual

1. **Redundant case:** Group 1 `HighPriority+LowPriority`, Group 2 `LowPriority` → effective shows `LowPriority`; warning on Group 1.
2. **Valid shared tag:** Group 1 `AutoFDM+SG`, Group 2 `AutoMissing+SG` → effective shows both OR branches; **no** warning.
3. **OR intent:** Group 1 `HighPriority`, Group 2 `LowPriority` → effective `HighPriority or LowPriority`; no warning.
4. **Save:** redundant config still saves and dispatches same as simplified logic (refs unchanged).
5. **Job env summary** matches effective line under editor.

### Automated

```bash
npx vitest run shared/src/job-plan-routing-ux.test.ts
cd frontend && npx vitest run src/components/projects/RoutingGroupsEditor.test.tsx
npm run test:backend -- job-plan   # regression; no backend changes expected
```

## Team alignment (one paragraph)

Routing groups fixed correctness; this follow-up fixes **comprehension**. Authors see an **Effective routes** line derived from the same tag-set rules as dispatch, plus gentle warnings when a group is a strict superset of another (including the `(H∧L)∨L` case). We deliberately keep shared tags across groups and do not auto-rewrite plans on save in v1.
