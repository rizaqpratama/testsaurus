# ARCH-07 cross-cutting owner decision

Status: approved by the project owner for D-01–D-03 on 2026-11-06. This record
does not change the approved backend architecture standard. Relocation proceeds
incrementally and is recorded in implementation commits.

| Gate | Selected owner | Owner keeps | Participants and direction |
| --- | --- | --- | --- |
| D-01 dashboards | Test Execution | Dashboard layout, preferences, revisions, widget composition, and execution metrics | Reads Management catalog/coverage evidence and Identity access projections through public contracts; writes audit through Identity's sink. Management does not import Execution. |
| D-02 project backups | Test Management | Project backup/restore coordinator, archive format, project backup row, and restore ordering | Identity, Execution, Intelligence, and the dashboard owner register plain-data export/restore participants with a Management public registry at application composition. Management does not import participant internals. |
| D-03 audit | Identity | Audit ledger persistence, actor projection, project audit query, and sink contract | Each business context decides which events to emit and supplies diff/actor data. Platform owns only technical logging and transaction mechanics. Identity does not import business contexts. |

The intended dependency graph is acyclic: Execution consumes Management and Identity
public contracts; Management consumes Identity public contracts and owns a backup
participant registry; Intelligence and Execution register participant implementations
at application composition without Management importing them. Business contexts
emit audit records through an Identity public sink. Application composition can
register Identity's audit-derived health reader with Management's existing registry.

## Required compatibility checks before relocation

1. **Audit first.** Expose separate best-effort and transactional sink operations.
   Best-effort writes retain the current failure behavior. Transactional writes
   join the caller's opaque Platform transaction scope and propagate failures, so
   dashboard and backup rollback behavior remains unchanged. Preserve existing
   audit table, actor cache keys, query authorization, and response shapes.
2. **Dashboards second.** Move one controller/use-case group at a time. Preserve
   project write locks, revision conflicts, repeatable-read metric snapshots,
   default/private visibility, route metadata, and audit atomicity. Keep catalog
   and Identity access behind their existing public projections.
3. **Backup coordinator third.** Preserve the current archive format, one database
   restore transaction, ID remapping, FK/deletion order, rollback on a late
   participant failure, new-object cleanup, and post-commit knowledge work. Each
   participant performs only owner data access under the same opaque transaction
   scope. The coordinator owns the order and compensation, not foreign repositories.

Each step requires focused PostgreSQL and API regression tests, ARCH-02 checks,
backend build/typecheck, and a configured startup check. Existing exact exceptions
are removed only after the corresponding direct access is replaced.
