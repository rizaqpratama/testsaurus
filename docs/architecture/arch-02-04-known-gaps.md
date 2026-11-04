# ARCH-02–04 compatibility findings and retained work

## Pre-existing Cucumber schema mismatch

Release base `e31205e1ac1a70c7e471ae0c5a587a235eb8927e` has an entity targeting
`cucumber_migration_skips`, while InitialSchema creates `cucumber_migration_skip`.
No later registered migration renames it. Production uses migrations with
`synchronize: false`. A fresh migrated database therefore fails Cucumber skip-state
reads with PostgreSQL `relation "cucumber_migration_skips" does not exist`.

The architecture branch preserves that entity table name, migration history and
schema. Its PostgreSQL import contract test explicitly repairs only the disposable
fixture's table name before verifying provenance, skip removal and project isolation.
That test does not claim a fresh release database supports this flow unmodified.
A separate schema repair needs a data-aware migration for installations containing
either or both table names, including uniqueness, indexes and relationships; do not
silently rename a live table as part of this refactor.

## Dependent ownership migrations

These are exact retained exceptions, not new blanket access permissions:

- D-01 dashboard/review operations remain whole under ARCH-07. Their joined catalog/
  execution queries, catalog SQL filter helper use and transactional review writes
  need owner contracts preserving visibility and atomicity.
- D-02 backup/restore remains whole under ARCH-07, including ID remapping, deletion
  ordering, FK behavior and storage compensation. Its direct repositories are not
  replaced with independent writes that would split the existing transaction.
- D-03 audit calls retain existing best-effort versus transactional behavior until
  ARCH-07 provides an acyclic sink/query contract.
- Joined automation-health evidence is retained under the explicit
  [evidence gate](automation-health-evidence-gate.md). Management owns orchestration
  and mutations, while existing joined reads await Execution/audit contracts.
- Legacy Execution relation hydration and Intelligence hybrid SQL still contain
  existing catalog coupling assigned to ARCH-05/06. The public catalog migration
  does not establish correctness of arbitrary raw SQL or finish those workstreams.
- TypeORM relation callbacks and the central entity registry retain exact metadata
  exceptions. These cannot authorize foreign repository access.
- The scheduler still recognizes the same business partial-failure error through
  its now-public path. Its generic error-result mechanism belongs to ARCH-07.
  The historical outline-flattening migration also retains its exact dependency on
  the public pure catalog parser until migration-local replay rules are frozen.

Seven documented legacy context cycles remain. The graph among migrated context
implementations must remain acyclic and cannot use that baseline as an exemption.
Public capability, transaction and boundary checks are executable; policy ownership,
raw SQL and cross-cutting consistency still require the listed human review.

## Checkout corrections to planning assumptions

Use Yarn 4 through Corepack and Node 24 for this checkout; some issue validation
examples still mention npm. There is no persisted project-job-plan module/entity or
controller. The existing YAML format rules now belong to Management, while Execution
retains dispatch compilation and runtime persistence. See the
[dispatch contract](job-plan-dispatch-contract.md). Backend and frontend scope values
remain compatible with release; the existing backend-only AI_CHAT scope remains
absent from the frontend picker as before.
