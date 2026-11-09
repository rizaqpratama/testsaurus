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
- D-02 backup archive policy, restore ordering, API, scheduled executor, and
  `project_backups` record now belong to Test Management. Execution and
  Intelligence register owner-side export and restore participants through a
  Management public registry at application composition. The coordinator holds
  the one restore transaction and upload compensation list. Owner participants
  perform their own persistence work under the opaque transaction scope.
  Knowledge restoration and embedding run after commit. Database snapshot reads
  complete before object storage and knowledge-content reads.
- D-01 review queries and promotion now run in a Test Execution feature slice.
  The existing repeatable-read snapshots, case/run locks, catalog public reads,
  audit insert, and post-commit cache handling remain together. The flat review
  root and its six legacy HTTP operation exceptions are retired.
- GitHub workflow dispatch uses a Test Execution adapter behind a domain port;
  Management retains its separate catalog client. Jira ticket reading belongs
  to Intelligence, while comment and attachment transport belongs to Test
  Execution. The flat GitHub and Jira modules and their import exceptions are
  retired.
- Execution schedule queries now use Platform's public scheduler facade. No
  Execution repository directly reads Platform schedule or execution rows;
  the archival policy's relation decorator remains a metadata-only exception.

## Final validation and exceptions

The PostgreSQL backup round-trip and rollback suite passes. The configured
two-revision startup comparison passes after the review and transport relocation,
including restart, 238 exact routes, OpenAPI, authentication, database, and
storage checks. The real PostgreSQL review
suite passes all 28 tests, including concurrent promotion and audit rollback.
Backend build, typecheck, full unit suite, architecture lint, boundary tests,
and cycle check pass.

There are no unresolved business ownership gates or legacy HTTP operation
exceptions. The 72 remaining exact import exceptions comprise 66 TypeORM
metadata entries and six disposable PostgreSQL test-fixture imports; they are
retained under their narrow documented conditions.

The root `shared/` workspace has not changed. Its backend, frontend, and MCP
consumers therefore retain their existing exports.
