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
