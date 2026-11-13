# Scheduler Module

**Path**: `backend/src/scheduler/`  
**Controller**: `SchedulerController`  
**Services**: `SchedulerService`, `ScheduleRunnerService`  
**Entities**: `Schedule`, `ScheduleExecution`

---

## Overview

Generic cron-based job scheduler built on `@nestjs/schedule`. Supports both global admin-managed schedules and project-scoped schedules. Tasks are auto-discovered via `TaskDiscovery` scanning for providers implementing `TaskExecutor`.

---

## Entity Schema

```ts
@Entity('schedules')
class Schedule {
  id: string               // UUID
  name: string
  jobType: string
  payload: Record<string, unknown> | null
  cronExpression: string
  timezone: string         // default 'UTC'
  isEnabled: boolean
  projectId: number | null
  lastRunAt: Date | null
  nextRunAt: Date | null
  lastErrorAt: Date | null
  lastErrorMessage: string | null
  executionCount: number
  createdAt: Date
  updatedAt: Date
}

@Entity('schedule_executions')
class ScheduleExecution {
  id: string               // UUID
  scheduleId: string
  status: 'running' | 'completed' | 'failed'
  startedAt: Date
  finishedAt: Date | null
  result: Record<string, unknown> | null
  error: string | null
  createdAt: Date
  updatedAt: Date
}
```

---

## API Endpoints

### Global admin routes (SuperAdmin guard)

| Method | Path | Description |
|---|---|---|
| `GET` | `/schedules` | List all schedules |
| `POST` | `/schedules` | Create a schedule |
| `PATCH` | `/schedules/:id` | Update a schedule |
| `DELETE` | `/schedules/:id` | Delete a schedule |
| `POST` | `/schedules/:id/trigger` | Trigger immediate execution |
| `GET` | `/schedules/:id/executions` | List last 50 executions |

### Project-scoped routes (Auth + ProjectScope)

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/schedules` | `MANAGE_PROJECT_BACKUPS` | List project schedules |
| `POST` | `/projects/:projectId/schedules` | `MANAGE_PROJECT_BACKUPS` | Create project schedule |
| `PATCH` | `/projects/:projectId/schedules/:id` | `MANAGE_PROJECT_BACKUPS` | Update project schedule |
| `DELETE` | `/projects/:projectId/schedules/:id` | `MANAGE_PROJECT_BACKUPS` | Delete project schedule |
| `POST` | `/projects/:projectId/schedules/:id/trigger` | `MANAGE_PROJECT_BACKUPS` | Trigger project schedule |
| `GET` | `/projects/:projectId/schedules/:id/executions` | `MANAGE_PROJECT_BACKUPS` | List project schedule executions |

---

## Service Logic

### `syncAll()` (called on `OnModuleInit`)
- Loads all enabled schedules from DB and registers them as `CronJob` instances in `SchedulerRegistry`.
- Computes and stores `nextRunAt` for each active job.

### `syncScheduleToCron(schedule)`
- Stops and removes any existing cron job for the schedule ID.
- Registers a new `CronJob` that invokes `ScheduleRunnerService.run(schedule)`.
- Validates cron expression via `cron-parser` on create/update.

### `ScheduleRunnerService.run(schedule)`
- Creates a `ScheduleExecution` record with status `running`.
- Looks up executor in `TaskRegistry` by `jobType`.
- On completion: updates execution status, increments `executionCount`, sets `lastRunAt`/`lastErrorAt`.

### Task Discovery
- `TaskDiscovery` scans all providers on module init and registers any instance with `type: string` and `execute: function` into `TaskRegistry`.

---

## Known Task Types

| Type | Module | Description |
|---|---|---|
| `project-backup` | `project-backups` | Runs `ProjectBackupsService.createBackup(projectId, 'scheduled')` |
| `test-run-archival` | `archival` | Deletes test runs matching a per-project archival policy |
| `project-automation-failure-rate` | `automation-reporting` | Calculates daily automation failure-rate snapshots for configured projects |
| `test-case-automation-health-check` | `automation-health-check` | Marks stale `auto` test cases as `stale` when they have no qualifying GitHub execution within `payload.inactivityDays` (default 14). Bootstrapped globally at `20 0 * * *` UTC. Only scans projects that already have at least one GitHub-dispatched automated execution. Uses remaining Testsaurus history only — test-run archival can make cases look stale if recent GitHub runs were deleted. |
| `github-test-run-dispatch` | `test-runs` | Dispatches GitHub CI for one automated test run using the schedule owner's PAT and the run's latest automation configuration. Payload: `{ projectId, testRunId, actorUserId, recurrence? }`. Skips ticks when that run already has an execution in `pending`, `running`, or `ingesting`. Manage cadence on the test-run detail page (`WRITE_TEST_RUNS`); visible in `/admin/schedules` for ops history and trigger-now. |
| `hung-build-cleanup` | `test-runs` | Times out stale automated executions, including historical builds that block scheduled dispatch. Bootstrapped globally at 01:00 `Asia/Jakarta`, with `payload.maxAgeHours = 24`. `HUNG_BUILD_MAX_AGE_HOURS` seeds that value only when the schedule is first created. |
| `github-build-reconcile` | `test-runs` | Closes automated executions whose GitHub workflow run finished without Testsaurus receiving an ingest. Bootstrapped globally every 5 minutes (`*/5 * * * *`, `Asia/Jakarta`), with `payload.graceMinutes = 5`. |

### `hung-build-cleanup` details

- **Candidates:** automated executions in `pending`, `running`, or `ingesting`, with no `finishedAt`. Both the start time (falling back to creation time) and last update must be older than `maxAgeHours`. Draft, manual, finished, and recently updated executions are preserved.
- **Outcome:** sets the execution to `timed_out` and records `finishedAt`. Updates the parent test run only when this execution is still current. Scenario results, artifacts, callbacks, and GitHub identifiers are preserved. This job enforces a Testsaurus timeout; it does not inspect or cancel GitHub workflows.
- **Concurrency:** locks the run before the execution, rechecks eligibility inside the transaction, and skips locked rows. Concurrent cleanups are idempotent; builds busy with another write are retried on the next tick.
- **Audit:** the status change and a `TestRun` audit entry with action `scheduled_hung_build_cleanup` commit together. Includes the old status, execution ID/index, threshold, cutoff, schedule ID and schedule execution ID.
- **Late reports:** normal execution-specific ingest can replace `timed_out` with the reported outcome. Reports should include `executionId` or the correlated GitHub run ID to identify historical executions.
- **Operations:** `/admin/schedules` can edit the cadence, timezone, enabled state, and timeout hours (integer 1–8760), trigger cleanup immediately, and inspect `{ scanned, timedOut, skipped, currentRunsUpdated, maxAgeHours, cutoff }` in execution history. Bootstrap preserves existing disabled/customized schedules. Project-scoped schedules cannot execute global cleanup.

### `github-build-reconcile` details

- **Candidates:** automated executions in `pending`, `running`, or `stopping`, with no `finishedAt` and a GitHub run ID, untouched for `graceMinutes`. Executions in `ingesting` are never touched; the hung build cleanup still covers them.
- **Outcome:** reads the GitHub run with the dispatching user's PAT. Once GitHub reports it `completed` and `updated_at` is older than `graceMinutes`: `cancelled` → `cancelled`, `timed_out` → `timed_out`, every other conclusion (including `success`) → `failed`, because a finished workflow that never ingested produced no results.
- **Concurrency:** one conditional `UPDATE` that only matches an execution still in flight, so an ingest that lands first always wins. A late ingest can still replace the reconciled status.
- **Audit:** a `TestRun` audit entry with action `github_completion_reconciled`, the GitHub conclusion and the old and new status.
- **Operations:** `/admin/schedules` can edit the grace period (integer 1–1440 minutes). Result: `{ scanned, reconciled, skipped, graceMinutes }`. Project-scoped schedules cannot execute it.

### `test-case-automation-health-check` details

- **Candidates:** `automationTestCoverage = auto`, `status = active`, `isEmbedded = false`, in projects with at least one GitHub-dispatched automated execution.
- **Qualifying execution:** finished GitHub automated build where the item status is `passed`, `failed`, `error`, `other`, or `completed`. `skipped` and `not_executed` do not count. In-flight builds (`finishedAt` null) do not count.
- **Never-run cases:** a case with no qualifying GitHub result is stale when `now - max(lastBecameAutoAt, createdAt) > inactivityDays`. `lastBecameAutoAt` comes from audit history when coverage became `auto`; restoring Auto starts a fresh window.
- **Audit:** writes a standard `TestCase` update diff plus `action: scheduled_health_check` and a human-readable `reason` in the audit payload; `actorSub` is `scheduled health check`.
- **Result payload:** `{ scanned, stale, flipped, healthy, unchanged, errors }`. Any flip error fails the schedule execution so `/admin/schedules` shows `failed` and stores the counts in `result` when partial progress occurred before the throw.
- **Payload validation:** `PATCH /schedules/:id` merges incoming `payload` keys and rejects invalid `inactivityDays` for this job type.
