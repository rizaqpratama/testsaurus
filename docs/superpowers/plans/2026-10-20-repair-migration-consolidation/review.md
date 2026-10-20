# Repair migration review — 20 October 2026

Scope: migration-related changes from dev `e36d49e7cf7f01edc041ea229407ad047743dde3` to branch HEAD `4139d01`, followed by the uncommitted consolidation. This is not a review of every runtime change on the branch. The user confirmed the repair feature has never been deployed.

## Standards

Resolved unnecessary migration churn: 14 unpublished repair migrations now become one, retaining `CreateAutomationRepairJobs1791700000000`. Removed the unused case-reservation table, intermediate publishing credential columns, repair job/attempt/history rewrites, and tests dedicated to those obsolete transitions. Updated the explicit migration registry and deployment instructions.

The consolidated rollback removes child tables before jobs and removes only repair integration columns from existing test-run tables. Published dev migrations are unchanged. No remaining fresh-deployment blocker was identified.

Deployment prerequisite: dev has no repair migrations applied. A local database with the complete experimental sequence remains usable because the retained migration identity is already applied. Partially migrated experimental databases need reconciliation; migration-name matching cannot detect incomplete schemas. Existing experimental databases must use their original sources for rollback or an explicitly planned disposable reset. No application data or migration ledger was reset or rewritten during this review.

## Spec

The migration creates the five tables and all columns currently mapped by repair entities. It preserves manual publication defaults, opt-in per run, unique dedupe/build constraints, attempt uniqueness, foreign keys and cascades. Existing completed/failed executions with ingests get their latest ingest timestamp as report readiness; running executions and executions without reports stay unready. Existing test evidence is preserved.

Scheduling compatibility columns and the entity's protocol default remain as currently implemented. New application-created jobs explicitly use protocol 2; removing runtime compatibility was intentionally outside this migration cleanup. No remaining fresh-deployment requirement gap was identified.

## Verification

- PostgreSQL migration and repair suites: **204 tests passed across 18 files**, with both PostgreSQL opt-in URLs enabled. The child test environment omitted the configured backend publishing token so credential-absence fixtures remain isolated.
- After expanding the experimental-history fixture, all seven consolidated migration tests passed again.
- Backend TypeScript checking passed.
- A separate transaction applied the original 14 migrations and the consolidated migration to two disposable schemas. Catalog comparison confirmed identical column types/nullability/defaults, indexes and constraints, excluding only the intentionally removed reservation table.
- New tests cover current entity/schema alignment, readiness backfill, existing evidence preservation, publication defaults, unique constraints, foreign keys/cascades, down/up, and TypeORM's retained-identity behavior with the complete old ledger.
- `git diff --check` and AST-only `graphify update .` passed. No worker or backend environment configuration was changed.

Remaining findings: Standards 0; Spec 0, within the documented first-deployment scope.
