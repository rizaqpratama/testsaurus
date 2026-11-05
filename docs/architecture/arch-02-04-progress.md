# ARCH-02–04 implementation progress

Branch: `refactor/arch-02-04-boundaries-identity-catalog`
Base: `e31205e1ac1a70c7e471ae0c5a587a235eb8927e`
Target: `release/refactor-hexagon-arch`

This is an incremental implementation record. Core scoped implementation is now
consolidated; issue closure still depends on the acceptance limits below.

## Current review status

| Issue | Implemented scope | Remaining acceptance limits |
| --- | --- | --- |
| #163 / ARCH-02 | Executable resolved boundary/layer/slice/public-contract/ownership checks, exact legacy inventories, cycle ratchet, retired-root guard, 30 fixtures and CI wiring | Meets its stated enforcement scope. Static checks cannot prove raw SQL ownership or transactional meaning; review obligations remain explicit. |
| #164 / ARCH-03 | Identity entities and 52 operation slices, JWT/API keys/scopes, owner-side authorization, membership and controlled credential capabilities; unchanged crypto in Platform | Reported backup/audit runtime access is repaired and independently rechecked; metadata-only registration remains explicit. Final validation/issue closure is separate. |
| #165 / ARCH-04 | Catalog entities/rules and 71 slices, public execution/Intelligence contracts, import, coverage/health orchestration, GitHub discovery and definition formats | D-01–03, joined health evidence and legacy Execution/Intelligence consumers await ARCH-05/06/07 contracts; do not close the full issue yet. |

See the [completion audit](arch-02-04-completion-audit.md) for literal acceptance
verdicts and the remaining implementation sequence, and [known gaps](arch-02-04-known-gaps.md)
for the repaired Cucumber schema mismatch and precise retained-work boundaries. Historical checkpoints below record
incremental evidence; the latest consolidated validation supersedes earlier counts.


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

## Enforcement and configured validation checkpoint

- Architecture fixtures now cover exact metadata use, inferred/aliased public
  type leaks, SDK/persistence exports, unknown roots, ownership gates, class/DTO
  conventions and legacy controller growth. Exact gate imports are inventoried,
  and execution reports have an explicit Execution owner. Import exceptions reject
  duplicates, empty ownership/rationale, and stale entries. The production graph
  separates lint-validated metadata and test imports; 15 legacy cycles remain.
- Identity's temporary common/scopes path is removed after all backend consumers
  moved to public/scopes. Auth and entity tests now sit beside their owners.
- Configured startup comparison against e31205e passed for candidate 7430d98 on
  Node 24.22.0: 237 method/path registrations (including multiplicity), canonical
  OpenAPI for 158 paths, 65 migrations, 59 tables, task registration/schedules,
  real JWT/API-key access, object-storage round trips and restart persistence.
  YAML mapping order is canonicalized; Swagger UI HTML is compared as bytes.
  Evidence is in arch-02-04-startup-evidence.json.
- All 13 PostgreSQL persistence suites ran against a separate owned, disposable
  pgvector container: 99 tests passed, none skipped. Existing fixed fixture ports
  were occupied, so an explicit test-only port override and random loopback mapping
  were added; the existing database services were not reused or altered. Reproduce
  with Node 24 and `corepack yarn test:migration:persistence` (Docker required).

Remaining business work is unchanged: D-04 model secret custody; D-05 project
composition; catalog beyond tags; transaction integration for affected workflows;
then final compatibility cleanup and repeat configured validation for those changes.
No issues have been closed and no PR has been opened.

## D-04 credential policy checkpoint

Identity now owns model credential sealing, chat/discovery access policy, environment
key selection, Google Chat payload handling and existing Atlassian/Cucumber fallback
credential selection. Intelligence retains synchronous client construction and copies a
minimal authoritative security projection at the boundary. Configuration and sealed
payload remain in one existing row save; no schema split or independently committed
secret write was introduced. See credential-custody-contract.md for the selected storage
ownership and failure semantics. Existing SSRF/endpoint-pinning, webhook, Cucumber and
Jira suites pass through the actual Identity policies; added tests cover access denial,
provider mismatch, purpose differences, real cipher compatibility and failed rotations.

The remaining core business migration is Test Management beyond tags and D-05
composition/transaction participation. Configured startup validation must be repeated
for this checkpoint before calling the credential migration validated end to end.

## Catalog suites, folders and execution contract checkpoint

- Suite and workflow HTTP operations now have slice-local controllers/use cases/DTOs.
  Removed the unused legacy default-suite helpers and legacy suite module/service.
  Project creation still creates its default suite through its existing save sequence.
- Folder operations now have seven slices. External Intelligence/Cucumber consumers
  use a public folder capability returning plain data; subtree deletion, cache keys,
  normalizing names and best-effort audit call timing are unchanged. D-03 folder
  audit calls retain exact transferred exceptions.
- Execution's direct catalog repository registrations and definition/configuration
  lookups now use a public catalog capability. Snapshot copies preserve tags and the
  existing four-level folder background depth. Existing relation hydration on legacy
  execution API responses still needs separate cleanup; this checkpoint does not
  claim every legacy Execution consumer has migrated.
- Platform provides an opaque, in-process token for demonstrated transaction sharing.
  It captures existing DataSource.transaction callbacks and binds explicitly scoped
  owner repository work to the same runner. No persistence handle crosses a public
  API. Unscoped calls remain independent; only the original coordinator controls
  commit/rollback/release. No schema or isolation changes were introduced.
- Node 24 backend suite: 95 files / 1,128 tests pass; 16 files / 110 tests skipped
  without opt-in external services. All 15 disposable PostgreSQL suites pass:
  109 tests, none skipped. This includes actual compiled catalog providers/schema,
  scoped repeatable-read visibility, uncommitted reads/rollback, background depth,
  default-workflow demotion and suite deletion restrictions.
- Architecture lint passes over 603 files; 15 documented legacy cycles remain.
  Private catalog dependencies were replaced, and exceptions transferred by explicit
  source/target mapping. The migrated context graph remains acyclic.

Next: D-05 overview composition, projects/test cases/embedded scenarios, Cucumber,
coverage/health jobs and job-plan configuration. Repeat configured startup/OpenAPI
comparison for this committed checkpoint and again after subsequent migrations.

## Project composition checkpoint

Project CRUD/list/overview now have six catalog slices. Removed the legacy project
controller/service/module. Identity membership IDs replace the foreign membership
join; super-admin behavior, ordering, cache keys and invalidation remain unchanged.
Execution owns and registers the existing run evidence query through a Management
public registry, preserving counts, workload, leaf-only pass rates and live coverage.
The catalog overview has no reverse Execution imports. See project-composition-contract.md.

Configured startup exposed a missed Project repository injection in Google Chat
settings after the catalog repository removal. That consumer now uses a plain catalog
project-label capability, preserving its duplicate existence/label lookup sequence.
The failed 72cb249 startup run is not passing evidence; repeat against the correction.

Validation: 33 focused project/composition/notification tests pass; all 109 PostgreSQL
tests pass, including the original project aggregate assertions against both owner
queries. Backend typecheck passes. Architecture lint: 615 files; 12 documented legacy
cycles, down from 15. Job-plan composition and the remaining catalog operations are
still pending; no issue is complete yet.

## Usage-limit handoff

The user requested stopping new work near their usage limit. Three additional
query slices now own title-conflict checks, metadata-key suggestions and project
steps; their old handlers and service methods are removed. Existing test-case
assertions exercise the real query providers (101 affected tests pass). Architecture
lint passes over 621 files with 12 documented legacy cycles. The remaining test-case
service stays active for its unmigrated operations.

The corrected project checkpoint c8500e8 passed the full configured comparison with
e31205e: 237 routes, 158 OpenAPI paths, unchanged migration/table/task/schedule state,
real JWT/API-key flows, storage and restart. The harness follows the relocated scopes
module and canonicalizes unordered enum values emitted by the Swagger compiler;
it still compares every enum value and preserves order for other arrays. A final
comparison will cover the committed query extraction. See arch-02-04-resume.md for
remaining work and exact validation commands; no issue is complete yet.

## Resumed test-case commands and Intelligence seams

After the usage reset, committed the three case query slices as 75dd415; their clean
startup/restart/API comparison against e31205e passed (237 routes, 158 OpenAPI paths,
unchanged migration/table/task/schedule state, real JWT/API-key/storage checks).

Seven further catalog slices now own metadata replacement/key deletion, individual
tag add/remove, bulk tags, folder ordering and reference synchronization. Shared
record lookup/snapshots and cache invalidation live in the catalog domain because
both migrated and remaining operations use them. Transaction bodies, project lock
order, reference conflict handling and post-commit cache/audit behavior are retained.
Real PostgreSQL failures injected after actual writes verify bulk junction, reference
clear/reassign and order updates roll back without publishing cache/audit effects.
All 15 PostgreSQL suites pass: 112 tests, none skipped.

Semantic search, similar-case lookup and project embedding commands now have four
Intelligence slices, preserving existing routes, authorization, filter normalization,
limit caps, scores, disabled responses and error handling. Similar-case lookup checks
case existence through the public catalog definition capability.

Catalog creation/update no longer imports Intelligence providers or parsers. A
catalog-owned optional post-commit enrichment registry is supplied once by Intelligence.
Missing enrichment remains a no-op; duplicate registration fails. Tests verify creation
rollback publishes nothing and successful creation commits and clears caches before
embedding/audit. This removes 69 obsolete or now-acyclic runtime edge exceptions.
Architecture lint passes over 646 files; seven documented legacy cycles remain.

Node 24 full backend suite passes: 97 files / 1,137 tests, with 16 files / 113 tests
skipped without external opt-ins. Additional effect-order/registry assertions pass
in their 96-test focused run. Backend typecheck passes. Repeat configured startup
for this committed checkpoint before claiming end-to-end validation of the new wiring.
Remaining case CRUD/search/anomaly operations, public Intelligence/Cucumber write
contracts, Cucumber, coverage/health and job-plan configuration are still active work.

## Case CRUD, search and public contract checkpoint

All remaining case CRUD, embedded/root creation, duplication, keyword search and
Gherkin anomaly operations now have catalog slices. Removed the legacy test-case
service/controller/module and their DTO directory. Shared creation/reference/sequence
rules and the search implementation live in the catalog domain because multiple
operations reuse them; no sibling slice import is introduced. Existing lock order,
nontransactional update behavior, invalid-legacy-content handling, cache timing,
metadata cascade avoidance and reference conflict rules are preserved.

Intelligence, Cucumber, health and review consumers now import CatalogCasesFacade.
Its explicit public input shapes expose no membership-filter authority or internal
SQL types. Results copy established shared API data, including plain folder/tag/
metadata objects, without persistence prototypes or relation back-references.
Review's five filter validators are local to its gated DTO, replacing its private
catalog request-class import while retaining transformation/validation behavior.

Node 24 backend suite passes: 98 files / 1,140 tests; 16 files / 116 tests skipped
without opt-ins. All 15 PostgreSQL suites pass: 115 tests, including plain public
write/lookup results, metadata replacement, concurrent creation with project locks,
reference/sequence allocation, and failed creation with no published effects.
Backend typecheck passes; architecture lint passes over 670 files with seven legacy
cycles. A clean configured startup comparison is required for this new checkpoint.
The prior 34b41de command/enrichment checkpoint passed that full comparison.

Remaining scope: Cucumber import slices, coverage/health jobs, job-plan configuration
and D-05 dispatch contracts; catalog entity/support-file relocation and dependent
legacy contracts/exceptions as permitted by D-01–03 and #166–168. No issue is closed.

## Coverage and health orchestration checkpoint

Coverage project capture, all-project capture and history retrieval now have catalog
slices, with shared owner-local capture/summary rules. Dashboard metrics use the public
CoverageFacade, and Intelligence uses a plain public summary capability instead of a
private helper. Existing project locks, daily/version deduplication, coverage population,
per-project retry behavior, bounds and gap metadata are retained. Legacy coverage wiring
now contains only its unchanged scheduler adapter and bootstrap.

Automation health orchestration now has a catalog use case and maintenance facade.
Its unchanged joined read statements remain behind a narrow, plain-count/ID evidence
seam in the legacy adapter pending D-03/ARCH-05 owner contracts. This is an explicit
remaining ownership exception, not a claim that foreign execution/audit SQL migrated.
See automation-health-evidence-gate.md. Scheduler names, payload parsing, actors,
per-case updates, partial-failure error identity and result counts remain unchanged.

Focused scheduler/health/coverage/composition checks pass (17 tests). All 15 real
PostgreSQL suites pass: 116 tests, none skipped. New health contract evidence covers
qualifying GitHub results, skipped outcomes, audit transition and creation grace periods,
low-priority eligibility, excluded populations and subsequent catalog updates.
Backend typecheck and architecture lint pass (675 source files; seven legacy cycles).
The full configured case checkpoint 45cc74b passed the release comparison; a fresh
comparison will verify this new coverage/health composition after commit.

## Cucumber import checkpoint

Six Cucumber browse/import/folder-sync/skip operations now have catalog slices.
Shared source traversal, scenario reconstruction, provenance/skip state and local
folder destination rules remain owner-local. The fixed-origin HTTP adapter retains
Identity credential custody, complete-user-or-complete-server fallback, constructor
snapshot of server settings, enabled-before-cache ordering, cache keys/TTL and
error translation. Removed the legacy import service/controller/module and DTOs.
Existing operation IDs, validation, actors and per-item partial failures are retained.

All 18 Cucumber adapter/slice tests pass; the full backend suite passes 99 files /
1,146 tests. All 15 PostgreSQL suites pass 117 tests, including actual import writes,
provenance deduplication, skip removal and local/remote project isolation. Typecheck
and architecture validation pass (691 source files; seven documented legacy cycles).

The PostgreSQL test exposed a pre-existing release defect: InitialSchema creates
`cucumber_migration_skip`, but the entity targets `cucumber_migration_skips`.
The test explicitly renames only the disposable fixture table before exercising
behavior. Production migrations/schema are unchanged. This is not evidence that
Cucumber works on a freshly migrated release database without that separate repair.

The configured startup comparison for 22c2033 found the coverage scheduler module
had become unreachable when dashboards switched to the public facade. AppModule
now registers CoverageReportingModule explicitly. A new committed comparison must
verify that all seven task types and bootstrap schedules are restored.

## GitHub discovery and D-05 format checkpoint

Four GitHub catalog discovery endpoints now have Management slices and slice-local
request validation. Their fixed-origin HTTP adapter retains the existing organization
fallback, pagination, file/profile discovery, IDs, sorting and error mapping. Identity
resolves PATs, and Management reads its own project owner configuration. Execution's
configuration editor consumes the plain CatalogDiscoveryFacade branch capability.
Runtime status/attempt/cancel/rerun methods remain in the legacy Execution integration.

Verified checkout reality against #165: there is no persisted job-plan configuration
module or controller. The former project-job-plans directory held only pure format
rules and tests. These rules now live in Management domain with a minimal public
format capability for Execution; compilation, branch/runtime interpretation and
execution YAML persistence remain in Execution. See job-plan-dispatch-contract.md.

The full backend suite passes 99 files / 1,146 tests. The 32 GitHub discovery/controller
checks retain the previous credential, API-error, branch/ref and profile assertions.
The clean 56c552f checkpoint passed all configured startup/restart checks, exact
237 routes / 158 OpenAPI paths, schema/migrations, real auth and storage roundtrips,
and the restored seven scheduler task types. Repeat after the new commit.

## Catalog ownership consolidation checkpoint

Catalog entities (projects, folders, cases/metadata, suites/workflows, tags, Cucumber
skip state and coverage snapshots) and SQL search helpers now reside in Management's
domain. An AST comparison confirms all 11 moved files retain identical declarations
and decorators, excluding import paths. Exact metadata/legacy exceptions transfer
with those paths; they are not broadened to authorize new repository access.

Catalog Gherkin rules now live in its domain. Execution, dashboard and historical
migration consumers use a public plain-data language contract; the error class has
one public identity shared with the implementation, preserving instanceof handling.
Coverage and health scheduler modules, executors and bootstrap adapters now reside
in Management; root composition still loads both explicitly. The only remaining
legacy health files are the documented joined evidence adapter/SQL island.
Removed two unreferenced legacy GitHub-connect DTOs; no route uses them.

Retired Identity/catalog flat source roots and the former common Gherkin helper now
reject new files in architecture validation. The existing historical ownership map
remains for interpreting inventories. Frontend/backend Scope comparison confirms
all backend names/values exactly match release; backend-only AI_CHAT is pre-existing.

The backend build, typecheck and all 15 PostgreSQL suites pass (117 tests), including
relocated production metadata and scheduler/health behavior. The independently
migrated context graph remains acyclic; seven documented legacy cycles remain.
See arch-02-04-known-gaps.md for precise dependent-work and Cucumber schema limits.
The committed aa9929d checkpoint passed clean configured startup/restart, exact
routes/OpenAPI, all task registrations/schedules and auth/storage/database checks.
A final committed comparison will verify the consolidated paths and composition.

## Final consolidated validation — 88c3612

The clean committed comparison against release e31205e passes startup and restart,
real allowed/denied JWT and API-key authentication, storage roundtrip, migration/table
comparison, all task registrations/bootstrap schedules, and exact 237 routes / 158
OpenAPI paths. JSON/YAML schema key and enum-set canonicalization is documented in
the harness; all other array ordering and API values remain exact. Evidence is saved
in arch-02-04-startup-evidence.json. No external paid model calls or browser E2E were run.

Node 24 backend build/typecheck pass. Full backend: 99 passing files / 1,146 tests;
16 opt-in files / 118 skipped without fixture services. All 15 disposable PostgreSQL
suites pass 117 tests, including the explicitly isolated Cucumber fixture repair.
Architecture validation passes 701 source files, all 29 fixtures, seven inventoried
legacy cycles and no migrated-context cycle. No stale/import-edge exceptions remain.
Graphify AST update completed after the source batches.

This turn added Cucumber slices, GitHub discovery/format ownership and the physical
catalog/rule/scheduler consolidation, including the coverage registration correction.
The code is committed locally; no push, PR or issue closure was performed. The
remaining cross-cutting acceptance limits and the pre-existing Cucumber schema
mismatch are explicit in arch-02-04-known-gaps.md. They are not silently treated as
completed migrations or fixed product behavior.

## Hardening plan and architecture cleanup — 3356b6b

The user approved the remaining-work plan in arch-02-04-hardening-plan.md. Platform
now defines PartialTaskFailureError; health retains its error name/message/counts
while inheriting the generic contract. The scheduler persists partial work without
importing a business error. Ordinary thrown result properties are not interpreted.

The two historical outline/reference migrations use frozen versioned local algorithms,
including trailing-tag cleanup, rather than live Management/Execution helpers. Golden
replay checks and existing malformed/error handling tests pass. Cycle baselines now
reject stale and duplicate cycles. Only obsolete entries were removed: the runtime
legacy graph drops from seven cycles to the single scheduler HTTP/Identity cycle.
The independently migrated graph remains acyclic. Thirty architecture fixtures pass.

3356b6b passed the clean c42a496 comparison: exact routes/OpenAPI, migration/table
names, scheduled jobs, auth/storage and full startup/restart. Raw evidence is under
/private/tmp/testsaurus-hardening-pure-startup. The following Cucumber fix deliberately
changes schema and requires the explicit reviewed schema-delta manifest.

## Cucumber repair and production packaging checkpoints

be5b4ff adds the registered, transactional Cucumber table reconciliation migration.
Singular/plural/neither/dual installations are covered, including ID collisions,
retained source records, uniqueness/FKs, conflict/orphan/length rollback and deliberate
refusal of unsafe automatic downgrade. The import contract test no longer patches
schema itself. All 16 PostgreSQL suites pass 130 tests, including persisted replay
and reversal of the frozen outline/reference migrations. Validation used disposable databases. The already-running local dev watcher also
automatically applied the registered repair; this was subsequently confirmed with
a read-only migration-table query. The earlier statement that the local database
was untouched was incorrect. Deployment and reconciliation limits are in cucumber-skip-schema-repair.md.

The clean c42a496 → be5b4ff startup/restart comparison passed with the explicit
cucumber-skip-schema-delta.json manifest: only the new migration and singular-to-plural
table rename differ. All 237 routes, 158 OpenAPI paths, auth/storage checks, schedules
and task registrations remain exact. Evidence: /private/tmp/testsaurus-hardening-cucumber-startup.
The full backend suite passes 101 files / 1,151 tests; 17 opt-in files / 131 tests skip
without fixture services. Backend typecheck passes.

d9a352d corrects an existing production-image packaging defect discovered by the
browser stack: @testsaurus/shared was a devDependency despite runtime imports, so
Yarn production focus omitted it and the backend exited with MODULE_NOT_FOUND.
It is now a runtime dependency; immutable installation passes without lock changes.
Developer environment files are excluded from Docker build context. The resulting
production backend and frontend images both boot and run the browser gates.

## Browser validation checkpoint

All 18 Chromium gates pass against the isolated production images. The formerly
skipped smoke test now creates a project and creates/edits a case through the UI,
records step evidence and an explicit manual scenario verdict, reloads both, verifies
non-member denial, deletes the case and verifies the empty folder and fail-closed
403 for the deleted resource. Folder/run setup and cleanup use authenticated APIs.
Step evidence and manual scenario verdict remain independent, as in existing behavior.

The harness has an HTTPS RSA/JWKS issuer and a fixture-owned Auth0 v4 encrypted session;
production frontend session handling and backend JWT verification remain active. No
production auth bypass was added. The old unpullable MinIO fixture is replaced with
the startup harness's pinned RustFS image. All fixture ports bind to loopback; setup
creates short-lived TLS material and teardown removes its project/certificates.
Report API tests now retain the /api/v1 prefix, and report page gates authenticate
instead of following a redirect to an unreachable external test hostname. E2E
Bundler typechecking passes; setup/teardown globals use the same concrete type.

The ordinary parallel image build exceeded the local Docker memory limit. A dedicated
single-worker builder completed production builds and the final suite (18 passed,
zero failed/skipped, 1.1 minutes). Reproduction and coverage limits are in e2e/README.md.

Additional broad checks are not claimed green: nine frontend unit failures were
reproduced unchanged on c42a496 (ReviewCaseList: one; ProjectTree: eight; 90 passing
in those baseline suites). The root typecheck reached unchanged MCP sources and hit
Node's default heap limit; backend/frontend/shared had passed before that step.
Backend and E2E typechecks, 30 architecture fixtures, and the 706-file architecture
check pass; one scheduler HTTP/Identity legacy cycle remains. See known-gaps.

## Final hardening verification — 6c7d200

The complete committed hardening checkpoint passed direct comparison with original
release e31205e1ac1a70c7e471ae0c5a587a235eb8927e. The only accepted schema differences
are RepairCucumberMigrationSkips1793600000000 and the fresh singular-to-plural table
rename in the reviewed manifest. Exact routes/OpenAPI (237 routes / 158 paths), real
JWT/API-key checks, storage roundtrip, all seven task registrations/schedules and
startup/restart pass. The final evidence replaces arch-02-04-startup-evidence.json;
the behavior-preserving 3356b6b comparison is retained in the hardening evidence file.

The browser evidence file records the passing 18-test Chromium run, last-run status,
source hashes, production-code revision and exact fixture/coverage limits. Backend
build/typecheck, 1,151 backend tests, 130 PostgreSQL tests, 30 architecture fixtures,
706-file architecture validation and E2E typecheck pass. Full-root validation limits
remain explicit in known-gaps. Graphify AST update completed; the owned single-worker
builder and E2E stacks/certificate fixtures were removed. Unrelated local directories
remain untouched. No merge, issue closure or production-database access was performed.

The five approved fixes are complete. The remaining architectural work is the one
scheduler HTTP/Identity cycle and the named D-01–03 / ARCH-05–07 integration contracts.
The local dev watcher's automatic migration application and the correction to the
earlier untouched-database statement are recorded above and in deployment notes.

## Final issue acceptance audit

Live issue descriptions were re-fetched with gh CLI and independently checked along
Standards and Spec axes against the original release. #163 meets its stated scope;
#164 and #165 remain partial because retained runtime consumers do not yet all use
owner public contracts. The exact paths and completion sequence are recorded in
[the completion audit](arch-02-04-completion-audit.md). No issue was closed.

PR #225's docs build was repaired with Tailwind PostCSS configuration and compatible
Fumadocs Core/UI pins. Docs build, immutable install, high-severity audit and the
706-file/30-fixture architecture checks pass. The default-heap root build passed
four workspaces then exhausted MCP's heap; the complete five-workspace production
build passes with a 4 GiB Node heap, reusing those four successful build caches.
Existing frontend unit failures still prevent claiming full-root checks are green.
Graphify AST update completed after the build configuration change.

## Findings follow-up, November 5

The user authorized fixing the final audit findings. Frontend stale request/link/
menu assertions were corrected; all 190 suites / 1,885 tests pass. Identity now owns
backup contact/member queries, deletion and restore through scoped public contracts.
Audit actor projections have a separate public capability preserving the old
non-secret response fields. PostgreSQL tests cover transaction rollback, concurrent
actor edits, deleted users, caches and credential exclusion. The original #164
public-contract finding is resolved according to an independent Spec recheck.

Scheduler HTTP operations now live in twelve Identity slices using a generic
Platform public administration capability. Platform exports only that facade,
rather than its internal scheduler module. Noun operation names were corrected.
All legacy cycle exceptions were removed; architecture validation passes with zero
cycles. Plain scheduler response DTOs retain exact Swagger schema names, fields,
required-field order, tags and operation IDs. Strict 500cc07→59f1cbd startup/restart,
237-route/OpenAPI/auth/storage/schema/migration/schedule comparison passes; evidence
is retained in arch-02-04-findings-identity-evidence.json.

The four GitHub discovery controllers share their existing logging behavior. Chat
uses an owner-scoped runnable case lookup. Execution's live case/folder/workflow
responses use owner projections with the original ancestor depth and a consistent
read scope; PostgreSQL compares the actual old relation JSON and verifies a
concurrent edit does not alter a frozen execution snapshot. Backend units: 1,151
passed. PostgreSQL: 18 suites / 139 passed. #165's remaining Intelligence and
cross-cutting consumers are still being implemented; no issue closure is claimed.

## Intelligence catalog search and coverage follow-up

The pushed cc64c7f checkpoint passes GitHub Node.js CI (run 41928261164), including
all builds and tests. Vercel still reports an account/deployment block separately.
The complete Identity/Execution checkpoint also passes strict 500cc07→cc64c7f
startup/restart, OpenAPI, routes, auth/storage and schema comparison in
/private/tmp/testsaurus-findings-consumers-parity.

Intelligence embedding/hybrid search now consumes catalog-owned projections rather
than reading/updating catalog tables. Management owns predicates and text/tag
scores; Intelligence retains vector persistence, provider work, ranking and MMR.
A shared repeatable-read scope preserves joined visibility. Candidate pages are
bounded at 1,000 and merge into the exact global top pool; the eligible population
is not truncated. Pure vector deprecated inclusion and missing-index sweep behavior
are preserved. See catalog-search-projection-contract.md.

A broader source check found two additional original catalog reads in active-case
chat lookup and AI coverage analysis; these are also moved behind owner contracts.
Coverage population/reference failure fallbacks remain independent. Backend unit
validation: 102 files / 1,154 tests pass. PostgreSQL: 19 suites / 145 tests pass,
including the frozen old SQL score/filter/order matrix, more than 1,000 candidates,
and concurrent catalog/vector edits. Typecheck and architecture validation pass
(757 files, zero cycles). D-01/D-02 catalog participants and health evidence remain
in progress; browser and final committed startup checks will be repeated after
those integrations.

## November 5 — final catalog consumer participants

Completed backup catalog export/restore participants, dashboard/measurement project
locks, filter counts, health definitions, failure-trend case membership, and review
selection/locked promotion through Management public contracts. Preserved original
coordinator write order and rollback, including coverage plus audit atomicity and
backup ID remapping/storage compensation. Added explicit Nest composition for the
backup and measurement public providers; runtime private-import exceptions were
removed rather than broadened.

Replaced the remaining joined automation-health adapter with registered Execution
and Audit plain evidence readers and a Management-owned eligibility query. Retired
the legacy runtime SQL and retained it only as a PostgreSQL oracle. Exact microsecond
cutoffs and concurrent snapshot behavior are covered. See the catalog backup,
dashboard/review, and automation-health contract documents for ownership and evidence.

Final Spec review caught one additional catalog access in BuildExclusionsService.
Its project lock now uses the existing scoped owner capability, retaining its error
message and lock order. PostgreSQL proves the lock remains held until coordinator
commit and a late reporting-settings failure rolls back exclusion history: all
151 tests / 20 suites pass. Standards review found no actionable findings; Spec's
single P2 is repaired with no other runtime catalog access found. The selected
D-01–D-03 participant decision record is committed alongside this bounded fix.

Final `f360588` browser verification passed all 18 production Chromium gates with
zero failures/skips. The original release-base startup comparator also passed the
final commit, preserving exact routes/OpenAPI/auth/storage/tasks/restart and only
the declared Cucumber schema delta. Backend typecheck passes. Graphify AST update
completed after the final code change. See the final tracked evidence and audit.

GitHub Node CI also passed at final code `f360588`: run 41962963191. The complete
production build and workspace tests are green. Later evidence-only commits do not
change the verified production source trees. Vercel independently reports
“Deployment was blocked”; its settings were not altered.
