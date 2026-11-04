# Identity directory consumers: audit and backup

This resolves the runtime Identity access findings from the ARCH-02–04 completion
audit. It is a participant extraction from D-02 and an actor-query extraction from
D-03; it does not assign the remaining backup or business audit workflow to Platform.

## Ownership and dependency direction

Backup consumes `IdentityDirectoryFacade` and plain contact/member projections.
Audit consumes the separate `IdentityAuditActorsFacade` actor projection. Identity owns user lookup, role lookup, membership export, deletion and
restore. Neither consumer imports Identity entities, repositories or SQL tables.
TypeORM relation callbacks and central registration retain their exact metadata
exceptions. They do not authorize queries.

Backup contacts expose only ID, email and name. The audit actor projection explicitly preserves the non-secret user fields already
returned by the old relation hydration, including timestamps and integration setup
metadata. It never copies token columns. Backup resolves user emails/IDs through
the same owner and preserves its existing serialized member section.

## Transaction and read consistency

Backup keeps its original `DataSource.transaction` and isolation. At the original
deletion position it calls `clearMembers` with the active opaque scope. At the
original restoration position it calls `restoreMembers` with that scope. Identity
borrows the same connection, resolves users and roles, and writes memberships and
role links in the existing order. It cannot commit or roll back independently.
Missing users/roles are skipped exactly as before; duplicate members or database
errors still abort the enclosing transaction. ID remapping, object compensation,
other participants and post-commit indexing remain in the coordinator.

Replacing an audit join with two unrelated reads would allow concurrent actor
updates to produce inconsistent projections. Audit now coordinates a short
`REPEATABLE READ` transaction for row selection and owner actor lookup. This is an
explicit read-isolation change from the previous untransactional joined queries:
each response uses one snapshot, including pagination count, instead of weakening
the old join's consistency. An existing coordinator scope is reused when present.
Cache keys, TTLs, deleted-actor fallback and best-effort `log()` are unchanged.
Transactional audit writes elsewhere are untouched.

## Scheduler authorization cycle

The generic scheduler previously imported Identity guards from its HTTP controller,
closing the last Platform/Identity context cycle. Its twelve HTTP operations now
live in Identity slices. They retain the original paths, guard order, scopes, pipes,
DTO classes, Swagger tags and operation IDs. They call Platform's plain scheduler
administration capability; cron registration, persistence, execution and task
discovery remain in the generic scheduler. Platform has no Identity dependency.
The obsolete cycle and operation exceptions are removed rather than broadened.

## Evidence

The disposable PostgreSQL contract suite verifies plain projections without stored
credentials, membership export/restore, skipped references, rollback spanning catalog
and membership writes, active-scope enforcement, concurrent actor updates, deleted
actors and cache behavior. Architecture validation reports zero context cycles.
Configured startup/API and final validation results are recorded in progress after
the committed checkpoint is compared.
