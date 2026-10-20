# Consolidate the unshipped repair migrations

RequestFeedback = false

The user explicitly requested simplification and removal of unnecessary migrations before this branch's first deployment to dev.

## Scope

- Replace the 14 branch-only repair migrations with one migration creating the current five repair tables, indexes, and test-run integration columns.
- Keep the original first migration identity so existing local databases do not rerun table creation. Leave local data and migration history untouched.
- Remove transitions between unreleased repair implementations, the unused reservation table, and tests that only exercise those transitions.
- Preserve published dev migrations and backfill readiness for existing completed/failed executions with ingested reports.
- Retain columns mapped by current entities, including compatibility scheduling fields. Preserve protocol default 1 for schema compatibility; current application-created jobs explicitly use protocol 2. Runtime protocol cleanup is outside this migration review.
- Update the migration registry and deployment guide. Explain the distinction between a first deployment and local databases with experimental history.

## Validation

Use PostgreSQL disposable schemas to verify entity/schema alignment, opt-in and manual-publication defaults, report readiness/data preservation, unique indexes, cascading relationships, rollback and reapplication. Check the TypeORM migration executor recognizes an already-applied original migration identity. Run backend type checking and repair tests. Update the AST knowledge graph after edits.

## Trade-offs

Deleting unpublished migration history is appropriate for the first deployment from dev. It does not reconcile or remove obsolete objects or ledger entries in local experimental databases. Normal startup skips the retained migration identity; rollback of such databases requires their original migration sources or an explicitly planned local reset. Do not reset databases as part of this work.
