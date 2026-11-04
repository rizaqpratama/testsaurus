# ARCH-02–04 implementation progress

Branch: `refactor/arch-02-04-boundaries-identity-catalog`
Base: `e31205e1ac1a70c7e471ae0c5a587a235eb8927e`
Target: `release/refactor-hexagon-arch`

This is an incremental implementation record, not completion evidence for #163–165.

## Implemented

- ARCH-02: retain the existing ESLint/CI tooling; add exact cyclic import-edge
  exceptions, rejecting new edges inside an already accepted context cycle.
  Reject duplicate/stale edge exceptions. The initial inventory has 262 unique
  edges; it was captured before migrating business operations.
- ARCH-02: reject explicitly annotated internal entity types in public contracts,
  including nested generic/union signatures and inheritance. Check literal
  CommonJS require calls in boundary lint and dependency scanning.
- ARCH-03: migrate the five role HTTP operations and the existing batch lookup
  into six Identity use cases, with slice-local controllers/DTOs. Register role
  seeding independently and remove the legacy role service/module/controller.
  Keep the Role entity at its existing path until metadata/consumer migration.
- Preserve existing role route decorators, super-admin guard metadata, system-role
  restrictions, PostgreSQL FK error translation, ordering and seed behavior.

## Validation of this checkpoint

- Architecture fixtures: 14 passing.
- Architecture lint: 498 source files; graph: 53 accepted legacy cycles, no new
  cyclic import edges.
- Backend: 91 test files passed, 14 skipped; 1,116 tests passed, 100 skipped.
- Role provider behavior: 15 existing assertions now exercise the slice providers.
- Backend build and typecheck passed.
- No configured startup comparison or PostgreSQL persistence run performed.
- The available shell runtime reported Node 22; repeat release validation under
  the project's required Node 24+ runtime before declaring migration complete.

## Remaining, in dependency order

1. Finish #163: explicit ownership for newer modules; restricted Platform public
   surface; metadata-only exceptions; exception integrity; inferred public type
   leakage handling and expanded fixtures. Current syntax checks require explicit
   public result types and review; they do not analyze inferred data flow.
2. Record concrete D-04/D-05 contracts and provider wiring. Implement owner-side
   resource resolvers without Identity imports of business repositories, and the
   opaque transaction scope only where a shared transaction is demonstrated.
3. Migrate users, membership, API keys, authentication, integration credentials and
   model-card secret custody; relocate crypto mechanics to Platform.
4. Migrate tags, suites/workflows, folders, projects, test cases, embedded scenarios,
   Cucumber import, coverage and health jobs, and job-plan configuration.
5. Replace consumers with Identity/catalog contracts; invert overview, semantic
   and execution-evidence dependencies; preserve lock/isolation/side-effect timing.
6. Remove completed compatibility paths/exceptions; compare configured startup,
   routes/OpenAPI, migrations, schedules and restart against the recorded base.

Keep dashboards, backup/restore and audit orchestration under #168's existing
D-01–03 gates. Broader Execution/Intelligence/Platform migrations remain #166–168;
only required integration seams belong to this branch. Do not close any of the
three issues based on this checkpoint.

## Second checkpoint — Identity and first catalog slices

Implemented after the initial role checkpoint:

- Extracted 21 user/profile/membership/integration operations into Identity slices,
  with a separate startup token migration provider and a public Identity facade.
  Removed the legacy user service/controller/module. Cross-context user-service
  consumers now import the facade; request types use public principal data.
- Moved users, memberships, roles and API-key entities into Identity without
  changing tables or decorators. Existing foreign TypeORM metadata and gated
  backup access retain exact temporary exceptions.
- Replaced ProjectScopeGuard's foreign repositories with an Identity-owned lookup
  registry and owner-side catalog/execution/Intelligence adapters. Existing 52
  guard assertions run against the actual adapters. Missing resolvers fail closed;
  duplicate registrations fail startup.
- Moved auth guards, JWT integration, auth decorators and canonical scopes into
  Identity. API-key then JWT global guard order is preserved. Removed the duplicate
  API-key service/provider registration; usage tracking now has one lifecycle owner.
- Extracted API-key create/list/revoke/validate operations and moved creation
  permission decisions out of the controller. Preserved hash cost, expiry,
  restriction defaults, key redaction and write-behind usage updates.
- Moved both existing encryption mechanisms and secret hashing to Platform public
  capabilities. Preserved formats and environment variables; generic crypto is
  registered once. LLM credential custody itself is still pending D-04.
- Migrated tag routes to four Test Management slices and removed legacy tag wiring.
- Replaced TestCasesService's direct ProjectMember lookup with Identity membership
  capability access. Catalog search behavior tests still pass.
- Added explicit operation IDs/tags to migrated documented routes to preserve
  OpenAPI identity when controller classes change.
- Restricted new Platform consumers to public capabilities. Public methods require
  explicit return types. Migrated context cycles fail independently of the legacy
  graph baseline. Test-only edges are excluded from the runtime cycle graph;
  boundary lint still checks test imports. Cycle exceptions were transferred only
  for the named migrated dependencies, not regenerated to allow arbitrary edges.

Validation: Node 24.22.0 backend suite passed (93 files / 1,120 tests;
14 files / 100 tests skipped). Backend build and typecheck passed. Architecture
lint passed over 548 files with 21 documented legacy cycles, down from 53.
The independently migrated context graph is acyclic. Architecture fixtures: 17.

Remaining: finish metadata/exception enforcement and newer-module ownership;
D-04 model secret custody; D-05 project-wide composition; catalog migration beyond
tags (including Cucumber, coverage/health and job plans); transaction contracts;
configured startup/OpenAPI and real PostgreSQL validation. The original remaining
list above describes the whole workstream and is superseded by this checkpoint
where operations are now implemented. No issue is complete yet.
