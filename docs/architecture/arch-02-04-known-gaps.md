# ARCH-02–04 compatibility findings and retained work

The [completion audit](arch-02-04-completion-audit.md) records the initial findings
and the November 5 repairs. #163 meets its enforcement scope. #164's backup/audit
runtime Identity access is replaced by owner contracts; #165 remains in progress.
Execution live projections and chat lookup are repaired; Intelligence search SQL,
D-01/D-02 catalog participants and health evidence still need owner integration.

## Cucumber schema repair implemented

The release had a singular migration table versus plural entity mismatch. The new
RepairCucumberMigrationSkips1793600000000 migration reconciles singular/plural/dual
installations without silently discarding rows, adds the entity's constraints and
resets generated IDs. The import contract test no longer renames a fixture table.
All 130 disposable PostgreSQL tests pass, including frozen historical replay and
conflict/duplicate/orphan/oversized-value rollback. The committed startup comparison
accepts only the declared migration addition and fresh-database table rename.

Deployment still requires a backup and stopped old writers. Ambiguous data blocks
the upgrade for explicit reconciliation; automatic down is refused because merged
and subsequently written data cannot be safely reconstructed. See
[cucumber-skip-schema-repair.md](cucumber-skip-schema-repair.md). Validation used
disposable databases. The existing local dev watcher automatically applied the repair after source registration changed; this was confirmed read-only.
No production database was accessed.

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
- The scheduler now recognizes Platform PartialTaskFailureError; health keeps its
  error name/message/counts as a subtype. The two historical outline/reference
  migrations now use frozen versioned migration-local rules, not business imports.
  Scheduler HTTP authorization still depends on Identity pending ARCH-07 composition.

One documented legacy context cycle remains (Identity → Platform → Identity through
scheduler HTTP authorization). Six cycles and their obsolete edge exceptions were
removed; stale and duplicate cycle exceptions now fail validation. The graph among migrated context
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

## Validation limits outside this hardening scope

All 18 browser gates now pass against isolated production images, including the new
authenticated catalog/manual-execution flow. Sessions are fixture-owned Auth0 v4
cookies with real RSA-signed API tokens and HTTPS JWKS verification; interactive
provider login/callback/refresh and external integration workflows remain untested.
The final deleted-case lookup intentionally returns 403 because project ownership
cannot be resolved and the existing scope guard fails closed.

A broader frontend unit run found nine failures in two unchanged suites:
ReviewCaseList.test.tsx (one source-shape assertion) and ProjectTree.test.tsx (eight
UI selector/behavior assertions). The identical nine failures were reproduced from
a clean c42a496 archive with the same installed dependencies (90 tests passed in
those two baseline suites). They are pre-existing, not treated as passing or changed
as part of this backend architecture/E2E hardening. A root typecheck also reached the
MCP workspace and exhausted Node's default ~2 GiB heap; preceding backend/frontend/
shared checks passed. MCP sources were unchanged. Full-root checks are not claimed
as green; backend and E2E typechecks pass separately. The final full production build
does pass with `NODE_OPTIONS=--max-old-space-size=4096` (five workspaces, four cached
from the immediately preceding successful builds); the default-heap MCP limit
remains for local commands. CI's build step explicitly uses the verified 4 GiB
heap after reproducing the same failure on GitHub. No compiler-check bypass was added.

## November 5 validation update

The nine frontend failures described above are historical: corrected pagination,
Results-link and Coverage-menu assertions now pass the complete frontend suite
(190 files / 1,885 tests, seven skips). The scheduler authorization cycle is also
removed; the current graph has zero context cycles. Backend units and 139 disposable
PostgreSQL tests pass. See progress for per-checkpoint startup evidence and the
remaining #165 consumers rather than treating older limits as still unresolved.
