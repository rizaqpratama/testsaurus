# ARCH-02–04 completion audit

Checked against the live descriptions of GitHub issues #163, #164 and #165 using
`gh` on November 5, the approved architecture standard, and the release base
`e31205e1ac1a70c7e471ae0c5a587a235eb8927e`. The implementation checkpoint is
`f360588`. This report supersedes the initial partial verdict; no issue closure or
merge is implied.

## Spec

| Issue | Implementation verdict | Evidence |
| --- | --- | --- |
| [#163](https://github.com/rizaqpratama/testsaurus/issues/163) | Implemented | Resolved-path ESLint boundaries, slice/layer/ownership checks, plain public contracts, exact temporary exceptions, cycle ratchet, local/CI wiring; 782 files and 30 positive/negative fixtures pass, zero context cycles. |
| [#164](https://github.com/rizaqpratama/testsaurus/issues/164) | Implemented | Identity owns user/membership/roles/API keys/auth/scopes/credential policy and scheduler HTTP authorization slices. Foreign backup/audit access uses owner contacts, full non-secret actor projections, and transaction participants; crypto mechanics remain Platform-owned. |
| [#165](https://github.com/rizaqpratama/testsaurus/issues/165) | Implemented | Catalog slices own projects/folders/cases/suites/tags/metadata/import and relevant configuration. Execution live definitions, Intelligence search/chat/coverage, backup, dashboard/review and health consumers use plain catalog capabilities. No runtime foreign catalog repository, relation hydration, or SQL remains in the reviewed consumers. |

The issue examples contain stale paths and npm commands. This checkout actually
uses Node 24, Yarn 4/Corepack and the migrated context paths. There is no persisted
project-job-plan module/entity/controller to move: Management owns the existing YAML
format, Execution retains dispatch/runtime persistence. These corrections do not
change the standard or expand the issues into completing #166–169.

## Findings repaired

- Backup Identity membership/contact access and audit actor hydration now use owner
  capabilities. Full non-secret audit wire fields, deleted-actor fallback, caches,
  best-effort logging and transactional restore behavior are preserved.
- Execution live case/folder/workflow reads use plain definitions inside consistent
  read scopes while frozen execution snapshots remain unchanged.
- Intelligence owns vector/provider/ranking logic; Management owns catalog predicates,
  text/tag evidence and derived document writes. Bounded 1,000-row owner pages preserve
  the global result pool. Pure similarity reads include the source vector in the
  same snapshot. Active-case chat and AI coverage evidence also use owner contracts.
- Backup catalog export/restore participants preserve archive shapes, IDs/FKs,
  deletion order, shared transaction, storage compensation and post-commit work.
- Dashboard and measurement retain their project lock. Pie counts, health sources,
  trend case membership and review filters/promotions use scoped owner operations.
  Coverage and audit still commit atomically, including concurrent/retry behavior.
- Joined automation-health SQL is replaced by registered Execution/Audit evidence
  readers and Management eligibility in one read snapshot per previous statement.
  PostgreSQL timestamps preserve microseconds; the legacy SQL is a test oracle only.
- Scheduler HTTP authorization now belongs to Identity. The Platform implementation
  no longer imports Identity, exports only its approved public administration facade,
  and preserves exact Swagger metadata. All context cycle exceptions are retired.
- The four GitHub discovery controllers share their unchanged logging helper. The
  duplicated Intelligence read-snapshot helpers are consolidated locally.
- Nine stale frontend assertions now match current pagination, Coverage-menu and
  Results-link behavior; the complete frontend suite passes.

See the [Identity](identity-directory-consumer-contract.md),
[Execution](execution-live-catalog-contract.md),
[search](catalog-search-projection-contract.md),
[backup](catalog-backup-participant-contract.md),
[dashboard/review](catalog-dashboard-review-contract.md), and
[health](automation-health-evidence-contract.md) contracts for precise ownership and
transaction decisions. The final bounded fix retains the build-exclusion project
lock until coordinator commit and rolls back exclusion history if settings fail.

## Standards

Independent Standards review of `4cfff09...fed98c3` found zero blockers or actionable
violations. Spec review found one P2: the build-exclusion project lock still used catalog SQL.
It now uses the scoped catalog lock capability. The final Spec sweep found no other
runtime catalog access; #165 is implemented with the committed
[participant decision record](cross-cutting-catalog-participation-decisions.md).
Review totals: Standards 0 actionable findings; Spec 1 P2 fixed, 0 outstanding. Standards also
reviewed `fed98c3...f360588` and confirmed no blocker in the bounded fix.
Earlier review findings about scheduler slice naming, internal module re-exports,
Swagger parity, source-vector snapshot scope, and duplicate snapshot helpers are
repaired. Tooling verifies boundaries; raw SQL semantics and cross-cutting consistency
remain explicit review obligations rather than a claim made by import lint alone.

## Validation

- Backend: 103 files / 1,155 passing tests; optional database suites are verified
  separately rather than counted as passing when skipped in the unit command.
- Disposable PostgreSQL: 20 suites / 151 passing tests, including real backup ZIP
  roundtrip and late rollback/storage compensation, concurrent dashboard/measurement
  edits, review membership/run locks and audit rollback, semantic-query equivalence,
  microsecond health cutoffs, and concurrent evidence visibility.
- Architecture: 782 files, 30 fixtures, zero context cycles.
- Frontend: 190 files / 1,885 passing tests, seven existing skips.
- Committed release-base startup comparison: all 237 routes / 158 OpenAPI paths,
  exact schemas, auth and API-key restrictions, storage roundtrip, scheduler types,
  registered schedules and restart behavior pass. Only the declared Cucumber schema
  migration/table repair is allowed. See
  [final startup evidence](arch-02-04-final-startup-evidence.json).
- GitHub [Node CI run 41962963191](https://github.com/rizaqpratama/testsaurus/actions/runs/41962963191)
  passes at `f360588`: immutable install, security audit, architecture fixtures,
  boundaries/cycles, complete production build and workspace tests.
- Backend, frontend and shared typechecks pass. The optional MCP typecheck with a
  4 GiB heap was stopped after ten minutes without a result to release local
  resources; a full root typecheck pass is not claimed. MCP sources are unchanged.
- Final production Chromium: 18 passed, zero failures/skips, from `f360588`
  (1.4 minutes with cached image layers after the initial clean-image build).
  [Browser evidence](arch-02-04-browser-evidence.json) records source hashes and
  the successful last-run status.

## Remaining limitations and later work

Wider D-01/D-02/D-03 orchestration and audit persistence/delivery relocation belongs
to ARCH-07; Identity and catalog participation at those gates is implemented here.
Metadata callbacks/central registration and explicit legacy Nest composition remain
narrow exceptions, never permission to query foreign repositories. Large candidate
projections may need measured performance optimization; no candidate truncation or
performance benchmark is claimed. Interactive external-provider login/callback/refresh
and arbitrary integration workflows are outside the focused browser gates.

The existing MCP compilation workload needs a 4 GiB heap for the complete production
build, which CI explicitly allocates. The Cucumber data reconciliation/rollback
limitations and the externally blocked Vercel deployment are documented in
[known gaps](arch-02-04-known-gaps.md). No deployment setting or production database
was changed.
