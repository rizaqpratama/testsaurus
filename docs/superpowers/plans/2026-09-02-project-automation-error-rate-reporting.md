# Project Automation Error-Rate Reporting Plan

> Historical proposal. The implementation now uses daily Automation Failure Rate snapshots (`failed + error`), rather than the latest-execution error-only calculation proposed below. For dashboard integration, use the [merged project dashboard plan and review](2026-10-07-customizable-project-dashboard.md), which records the current semantics and combined delivery plan.

## Purpose

Prepare each project to report an automation error rate on a future project dashboard. The setting lets project users select the automated test runs that contribute to that metric.

No dashboard UI is included in the initial settings work. The settings and data contract are designed so that dashboard work can be added later without changing the selection model.

## Product contract

- A project can select zero or more test runs for automation reporting.
- Only test runs in the same project with `executionMode = automated` are eligible.
- Each selected test run contributes its newest *completed* execution. A newer in-progress execution must not replace the last completed result in the metric.
- Error rate is `error item count / executed item count * 100`.
- Executed items include `passed`, `failed`, `skipped`, `error`, and `other`; `not_executed` is excluded.
- `failed` and `error` remain distinct. The error-rate numerator contains only `error` unless the product requirement is later changed to a combined failure rate.
- A project with no selection is `not_configured`; a project with selections but no completed executions is `no_completed_executions`.

## Persistence model

Add a normalized join table named `project_dashboard_automation_test_runs`.

| Column | Notes |
| --- | --- |
| `projectId` | Required project foreign key; delete cascades with project deletion. |
| `testRunId` | Required test-run foreign key; delete cascades when the test run is deleted. |
| `createdAt` | Records when the run was selected. |

Database constraints and indexes:

- Composite primary key or unique constraint on (`projectId`, `testRunId`) to prevent duplicate selections.
- Indexes on `projectId` and `testRunId` for settings lookup and cascade/lifecycle operations.
- TypeORM entity registered in `backend/src/database/database.config.ts`.
- An explicit, reversible TypeORM migration in `backend/src/database/migrations/`.

The application service must additionally validate that each selected test run belongs to the request project and has automated execution mode. A database foreign key prevents orphaned records, while service validation prevents cross-project or manual-run selections.

Do not store an array of IDs on `projects`; a join table handles multiple selections, deduplication, deletion cascades, and restore remapping cleanly.

## Backend API

Add a dedicated project-scoped selection resource:

| Method | Route | Scope | Purpose |
| --- | --- | --- | --- |
| `GET` | `/projects/:projectId/dashboard-automation-test-runs` | `READ_TEST_RUNS` | Return selected run IDs and lightweight selected-run metadata. |
| `PUT` | `/projects/:projectId/dashboard-automation-test-runs` | `WRITE_TEST_RUNS` | Atomically replace the selection using `{ testRunIds: number[] }`. |

`PUT` behavior:

1. De-duplicate the submitted IDs and reject duplicate values rather than silently accepting malformed input.
2. Load all IDs in the target project in a transaction.
3. Reject missing IDs, cross-project IDs, and runs with `executionMode !== automated`.
4. Replace the existing rows atomically so a partial selection cannot persist.
5. Write an audit-log entry with before/after selected IDs and the actor.
6. Invalidate the dedicated automation-quality cache if it exists.

Candidate discovery should reuse the existing paginated endpoint:

`GET /projects/:projectId/test-runs?executionMode=automated`

It already supports automated-mode filtering, search, status, suite, branch, and pagination. This keeps the selection resource focused on persisted configuration rather than duplicating test-run listing behavior.

## Project settings UI

Add an **Automation Reporting** item to the project-settings sidebar and a route:

`/projects/[projectId]/settings/automation-reporting`

The client component should:

- Load the saved selection and the automated-run candidates.
- Support server-backed search and pagination through the existing test-run list API.
- Display each candidate's name, suite/workflow, branch, current status, and latest-result summary where it is available.
- Allow multi-select, removal from the selected list, saving, loading/error states, and success feedback.
- Explain that the dashboard uses the latest completed execution of every selected run.
- Show an empty state when no automated test runs exist, with a link to create an automated run.

Follow `DESIGN.md`: CSS custom-property tokens, no raw Tailwind colors or `dark:` classes, maximum `font-semibold`, and `max-w-6xl` page width.

## Lifecycle, backup, and restore

### Test-run deletion

The test-run foreign key must cascade-delete its selection rows. The next settings read should simply omit the deleted run. Ensure any automation-quality cache is invalidated as part of test-run deletion.

### Project backup and restore

Update `ProjectBackupsService` to include selection configuration in a dedicated backup section.

- On export, save selected source test-run IDs.
- On restore, map each source ID using the existing restored `runMap`.
- Restore only mapped runs that remain automated in the target project.
- Emit a restore warning for selections that cannot be mapped, including runs restored as manual because their workflow could not be matched.
- Keep older backups compatible by treating the missing section as an empty selection.

## Future dashboard-quality endpoint

When dashboard work begins, add a separate read endpoint:

`GET /projects/:projectId/automation-quality`

Require `READ_TEST_RUNS`. Do not add `READ_TEST_CASES` and `READ_TEST_RUNS` together in `@RequireScope`, because the current guard interprets multiple scopes as **any**, not **all**.

Suggested response shape:

```ts
{
  availability: 'not_configured' | 'no_completed_executions' | 'ready',
  selectedRunCount: number,
  contributingRunCount: number,
  executedCount: number,
  errorCount: number,
  errorRate: number | null,
  contributors: Array<{
    testRunId: number,
    testRunName: string,
    executionId: number,
    executionIndex: number,
    finishedAt: string,
    executedCount: number,
    errorCount: number,
    errorRate: number,
  }>,
}
```

Query algorithm:

```text
selected automated test runs
  -> newest completed TestRunExecution per selected run
  -> TestRunItem rows for that execution only
  -> aggregate execution statuses, excluding not_executed
```

Use `TestRunExecution` rather than `TestRun.currentExecutionId` as the source of truth for this metric. `currentExecutionId` may point to a running or draft execution, whereas the reporting contract requires the most recent completed result.

The future dashboard should show an Error Rate card with its availability state, selected/contributing run count, and a contributor drill-down. It must not present `0%` as if it were a real result when the metric is not configured or has no completed executions.

## Cache policy

The current general project stats response is cached for five minutes. Do not depend on that cache for reporting selection changes.

For the future automation-quality endpoint, either start uncached or use a separate short-lived cache. Invalidate it whenever:

- the selection changes;
- a selected test run is deleted;
- an execution for a selected run is completed, re-run, or ingested with updated results.

## Test plan

### Backend

- Migration creates and removes constraints/indexes correctly.
- List and replace endpoints enforce membership and `READ_TEST_RUNS`/`WRITE_TEST_RUNS` scopes.
- Valid multi-run replacement, empty replacement, and repeat-save behavior.
- Missing, duplicate, manual, and cross-project IDs fail predictably.
- Selection changes write an audit diff.
- Deleting a run clears only its selection.
- Backup export/import preserves mapped selections and warns for unmapped/manual restorations.
- Future metric tests cover no selection, no completed execution, mixed statuses, exclusion of `not_executed`, latest completed execution versus newer in-progress execution, aggregation across runs, and rounding.

### Frontend

- Sidebar route and active state.
- Settings loading, empty, failure, save, and success states.
- Candidate listing uses automated-only filtering.
- Select/remove/save payload behavior.
- Permission-denied behavior.
- Future dashboard card availability states and contributor presentation.

## Delivery sequence

1. Add migration, entity, shared types, selection API, validation, audit logging, and tests.
2. Add project settings route, sidebar entry, API client, and automated-run selection UI.
3. Add backup/restore compatibility and lifecycle/cache invalidation.
4. In the later dashboard feature, add the automation-quality endpoint and dashboard card/drill-down.
5. Run backend and frontend regression suites, then manually verify: create automated runs, select them, ingest results, confirm the metric, delete a run, and restore a backup.

## Decision to confirm

Confirm whether **error rate** means only `executionStatus = error` (the recommendation in this plan) or a combined `failed + error` failure rate. The result should be named differently if the latter is chosen.
