# ARCH-07 infrastructure checkpoint

This checkpoint covers the first behavior-preserving increment of
[ARCH-07](https://github.com/rizaqpratama/testsaurus/issues/168). It does not close
the D-01–D-03 business ownership gates.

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

## Remaining ARCH-07 work

The D-01 dashboard, D-02 backup/restore, and D-03 audit coordinators remain at
their legacy roots. Their participant contracts from ARCH-02–04 are present, but
final coordinator ownership and dependency direction must be recorded with the
affected context owners before relocation. Preserve dashboard locks and snapshot
reads, the single backup restore database transaction and storage compensation,
and transactional versus best-effort audit behavior. These are separate review
increments and must not be moved into Platform as a shortcut.

The root `shared/` workspace has not changed. Its backend, frontend, and MCP
consumers therefore retain their existing exports.
