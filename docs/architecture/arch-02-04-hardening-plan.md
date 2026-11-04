# ARCH-02–04 remaining-work implementation plan

Continue on refactor/arch-02-04-boundaries-identity-catalog. Preserve unrelated local
files. Implement in separate reviewable commits; do not apply repairs to an existing
local/live database. The user approved planning and implementation of these fixes.

1. Remove scheduler business-error coupling. Platform publishes a generic partial
   task failure carrying a plain result object. The health-specific error extends it,
   preserving its name/message/result and scheduler failed-status persistence. Test
   success, ordinary failure, generic partial failure and health partial failure.
2. Freeze the two historical migration dependencies into versioned migration-local
   helpers. Retain their algorithm/error behavior and test replay with saved outline
   snapshots and row reference identities. Historical migrations no longer import
   changing Management/Execution implementations.
3. Prune only obsolete cycle and edge exceptions. Reject stale/duplicate cycle
   exceptions in addition to new cycles; retain the actual scheduler HTTP/Identity
   cycle under its existing owner. Run the full architecture fixtures and check.
   Validate unchanged API/schema/startup at this behavior-preserving checkpoint.
4. Repair Cucumber skip persistence with a new registered migration, not an edit to
   InitialSchema. Canonicalize on the entity's plural table. Handle singular-only,
   plural-only and dual-table installations, preserve existing rows/IDs where possible,
   reset sequences, add the declared uniqueness/FKs and reject ambiguous duplicate
   logical keys or orphan relations transactionally. Retain a dual-table source until
   a later explicit cleanup; do not silently discard conflicting records. Document
   rollback limits. Remove the test-only schema rename. Add real PostgreSQL upgrade,
   conflict/rollback, id allocation, uniqueness and delete-behavior tests. Record the
   intentional schema delta separately from the architecture compatibility evidence.
5. Replace skipped browser smoke coverage with authenticated catalog CRUD and manual
   execution flows. Strengthen only the isolated E2E auth fixture as needed, with real
   JWT verification and a test-owned Auth0 session; no production auth bypass or real
   provider credentials. Run the existing browser suite and document exact coverage.

Final verification: Node 24 build/typecheck, backend tests, architecture fixtures/check,
disposable PostgreSQL suites, clean committed startup/restart and API/schema comparison
with the explicit Cucumber migration delta, and browser tests. Update progress, known
gaps and resume/evidence documents. Larger D-01–03 ownership/transaction splits and
legacy Execution/Intelligence queries remain separate workstreams. Prior push was
authorized; new checkpoints stay on this branch, with no issue closure or merge.
