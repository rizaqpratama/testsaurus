# Cucumber skip-state schema repair

RepairCucumberMigrationSkips1793600000000 fixes the release migration's singular
cucumber_migration_skip table versus the entity's plural cucumber_migration_skips.
It is a new registered migration. InitialSchema and the entity table name stay intact.

Run the usual backend migration/startup process against a backup-tested database with
old application writers stopped. The migration requires transaction mode all or each
and locks both tables while reconciling them. It does not run against a developer's
existing database as part of this implementation or its tests.

- Singular only: rename in place, retaining IDs, timestamps and extra columns.
- Plural only: retain rows/IDs and ensure the declared constraints and generated ID.
- Neither: create the canonical entity table.
- Both: keep canonical IDs; copy missing records with source IDs where available;
  allocate collision IDs above both source ranges. Equal logical keys must have the
  same reason and actor values. Canonical creation timestamps win for equal keys;
  the complete original source, including timestamps, IDs and extra columns, is
  retained as cucumber_migration_skip_legacy_1793600000000. The old writable table
  name disappears, so stale applications cannot silently keep writing to it.

Duplicate keys within either table, conflicting cross-table values, orphan project/
actor references, oversized declared fields or an existing archive abort the upgrade.
Rows are not discarded or truncated. Reconcile reported conflicts before retrying.
Sequence operations can leave harmless allocation gaps after a failed transaction.

The canonical table has project-scoped source-key uniqueness, project-delete CASCADE,
actor-delete SET NULL, declared field lengths and an owned sequence above its IDs.
The retained archive is a reconciliation artifact, not an active application table;
keep it secured with the database and remove it only after reviewing reconciliation.

Automatic down is deliberately refused: merging tables and subsequent application
writes cannot be reversed safely by renaming or dropping a table. Roll back the app
with a database restore or use a reviewed forward repair. Back up before deployment.

PostgreSQL tests cover fresh/full migration and import without a fixture rename,
singular/plural/dual/neither cases, ID allocation/collision handling, exact-source
retention, conflicts/duplicates/orphans/length rollback, uniqueness and delete behavior.
The startup comparison accepts only the separately reviewed migration addition and
fresh-database table rename in cucumber-skip-schema-delta.json; routes, OpenAPI, other
schema names, task registrations, schedules and restart checks remain strict.
