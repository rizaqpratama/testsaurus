# ARCH-07 infrastructure checkpoint

This checkpoint records the staged, behavior-preserving increments of
[ARCH-07](https://github.com/rizaqpratama/testsaurus/issues/168).

## Platform responsibilities now in place

- `platform/database/` owns TypeORM connection configuration, the entity and
  migration registry, migrations, the query logger, and the existing opaque
  transaction-scope adapter. Entity metadata imports remain exact documented
  exceptions; they do not authorize foreign repository access.
- `platform/storage/` owns the S3 adapter. `platform/public/` exposes an abstract
  storage capability and Nest modules for the default and QA-report buckets.
  Existing bucket names, configuration, and object methods remain the same.
- `platform/scheduling/` owns cron registration, persistence, execution, task
  discovery, and generic payload-policy dispatch. Job executors and payload
  policies stay with Test Execution or Test Management. Business consumers use
  `SchedulerAdministrationFacade` for scheduler data; the archival policy's
  TypeORM relation to Schedule remains a metadata-only exception.
- `platform/http/` owns global response transformation, exception filtering, and
  security headers. Pagination DTO wiring is exposed from `platform/public/`.
- Existing Platform crypto and transaction contracts retain their configuration
  and formats. The AI guardrail and name-normalization policies have moved from
  `common/` to Intelligence and Test Management respectively.

## Business ownership now in place

- D-01 dashboard layout, preferences, metrics, and backup participation are in
  Test Execution. Its controller and service use public Management and Identity
  contracts for cross-context operations.
- D-03 audit ledger persistence, actor projection, query endpoints, and sink
  operations are in Identity. Callers retain control of which business events to
  emit; transactional and best-effort writes remain distinct.
- The D-02 project backup entity now belongs to Test Management, retaining the
  `project_backups` table and its relation to Project. The legacy coordinator,
  controller, and scheduled executor still live in `project-backups/` and access
  foreign repositories directly. Their relocation requires owner-side export and
  restore participants while preserving one restore transaction, ID remapping,
  storage compensation, and post-commit knowledge work.

## Remaining ARCH-07 work

Move the D-02 coordinator and API into Test Management and replace direct
Execution and Intelligence persistence access with public participant contracts.
Remove the corresponding exact architecture exceptions as each dependency is
replaced. Review remaining legacy business roots for explicit ownership.

The root `shared/` workspace has not changed. Its backend, frontend, and MCP
consumers therefore retain their existing exports.
