# Backend architecture conventions

This is the ARCH-01 migration foundation for [#162](https://github.com/rizaqpratama/testsaurus/issues/162).
The [approved backend architecture standard](testsaurus-backend-architecture-standard.md)
is authoritative, including while its status field says “Proposal”. These conventions
apply that standard; they do not replace it or incorporate earlier audit roadmaps.

## Current migration checkpoint

ARCH-02 enforcement and the scoped ARCH-03/04 implementation are consolidated on the
migration branch. Identity owns users, membership, roles, API keys and integration
credentials; generic crypto is registered by Platform; Management owns catalog entities and operations,
Cucumber import, coverage/health orchestration, GitHub discovery and definition-format
rules. Other contexts register their own resource authorization resolvers.
D-01–03 coordinators now belong to their selected contexts, and the flat review,
GitHub, and Jira roots are retired. ARCH-08 completes the composition:
`AppModule` imports only the five context modules, every HTTP operation is a feature
slice, and the legacy ownership map is gone. Remaining exact exceptions cover TypeORM
metadata and test fixtures, approved by the project owner in ARCH-08 review; see the
[ARCH-08 progress record](arch-08-progress.md) for the final composition and
exception inventory, the [ARCH-07 checkpoint](arch-07-infrastructure-checkpoint.md)
for infrastructure ownership and [known gaps](arch-02-04-known-gaps.md) for earlier stages.
See [migration progress](arch-02-04-progress.md) and
[startup evidence](arch-02-04-startup-evidence.json). The [D-04 credential contract](credential-custody-contract.md) now records logical
custody and existing-row persistence. [D-05 project composition](project-composition-contract.md) now selects membership, overview and job-plan definition/dispatch contracts. The foundation description below records ARCH-01's original state.

## Foundation and target layout

The backend remains one NestJS application and one database. ARCH-01 registered the
five context modules in `backend/src/app.module.ts` as empty composition boundaries and
moved no business operation or endpoint. As of ARCH-08, `AppModule` imports exactly
those five modules and declares no providers or controllers; configuration, cache,
database, scheduler and storage infrastructure are composed by `PlatformModule`.

```text
backend/src/
├── identity/identity.module.ts
├── test-management/test-management.module.ts
├── test-execution/test-execution.module.ts
├── intelligence/intelligence.module.ts
├── platform/platform.module.ts
├── shared/                     # backend-local generic primitives only
├── app.module.ts
└── main.ts

<context>/
├── <context>.module.ts         # registers its controllers/providers and imports
├── public/                    # deliberately exported cross-context capabilities
├── domain/                    # stable concepts shared across this context's slices
├── features/<action>-<subject>/
└── adapters/                  # concrete external-system/meaningful port implementations
```

Directory markers reserve space; they do not require placeholder abstractions.
Platform's generic database, storage, scheduling, and HTTP mechanisms are relocated
in the [ARCH-07 infrastructure checkpoint](arch-07-infrastructure-checkpoint.md).
The business coordination gates D-01 to D-05 below are resolved and implemented. Platform may add
`crypto/`, `logging/`, and `observability/` subdirectories when a real mechanism
needs them; empty placeholder layers are not required.
Platform is not a business context; its uniform skeleton does not require inventing
business slices or domain models for infrastructure. Do not add a sixth context.

## Vertical slices

One business operation is one `features/<action>-<subject>/` slice, including queries.
Use `<action>-<subject>.use-case.ts`, an injectable `<Action><Subject>UseCase`, and
`execute(input)` by default. A compelling exception must be explained in its PR.
Do not introduce a generic use-case base class, dispatcher, or `@nestjs/cqrs`.

Keep the controller, request DTO, behavior tests, and operation-specific policies
beside the use case. Controllers handle routing, request parsing/validation, auth
metadata, calling the use case, and obvious HTTP translation. Keep business decisions
in the use case or its collaborators. Do not add new operations to catch-all services.

Start collaborators inside the slice. Promote a concept to `domain/` only when it is
stable and shared by multiple slices in that same context. Existing TypeORM entities
may serve as local persistence/domain data models. Simple local repository access is
allowed; do not require repository ports, duplicate models, factories, or mappers.
Introduce ports for external integrations or when isolation/complexity justifies them.

The [reference slice](reference-vertical-slice.md) demonstrates `execute()`, a thin
controller, local persistence, and behavioral tests without adding a production route.

## Module ownership map

Paths below are relative to `backend/src/`. These are target owners, not claims that
the existing implementation already satisfies the boundaries. Workstream ownership
refers to issues, not developer assignments. Physical moves belong to those issues. Identity and catalog migrations now reside in `identity/` and `test-management/`, including entities, catalog language rules and scheduler adapters. The retired flat roots cannot accept new source. The table records the original areas; every area now has its owner, and only the exact exceptions in the [ARCH-08 progress record](arch-08-progress.md) remain.

| Current area | Target owner | Workstream and split |
| --- | --- | --- |
| `users/`, `roles/` | Identity | ARCH-03: users, memberships, roles, API keys, integration credential custody |
| `common/guards/`, auth decorators, `common/scopes.ts` | Identity | ARCH-03: auth integration/policies and scope contracts; generic throttling mechanics coordinate with ARCH-07 |
| `projects/`, `folders/`, `test-cases/`, `test-suites/`, `tags/` | Test Management | ARCH-04: catalog, embedded/reusable scenarios, metadata, suite/workflow configuration |
| `project-job-plans/` | Test Management / Test Execution | ARCH-04 owns catalog configuration; ARCH-05 owns dispatch/runtime interpretation; format rules now live in Management domain/public; Execution retains compilation and runtime state; see job-plan-dispatch-contract.md |
| `cucumber-import/` | Test Management | ARCH-04 owns import operations/adapter and catalog writes; Identity supplies credentials; Intelligence supplies AI enrichment through public contracts if needed |
| `test-runs/`, `archival/` | Test Execution | ARCH-05: runs, manual/automated execution, ingestion, artifacts, snapshots, archival policy and jobs |
| `automation-reporting/` | Test Execution | ARCH-05: execution-derived reporting, reporting selection/settings, scheduled reporting workflows |
| `test-run-reports/` | Test Execution | ARCH-05: native Allure report generation, storage association and report endpoints for test runs; its `forwardRef` cycle with `test-runs/` is removed by that migration |
| `coverage-reporting/` | Test Management | ARCH-04: catalog coverage policies/snapshots and its scheduled workflow; scheduler mechanisms remain Platform |
| `automation-health-check/` | Test Management | ARCH-04: test-definition health/reclassification policies and its scheduled workflow |
| `ai-chat/`, `ai-generation/`, `product-knowledge/`, `embedding/` | Intelligence | ARCH-06: tools, LangGraph orchestration, retrieval, embedding and knowledge adapters |
| `generation-profiles/`, `prompt-templates/`, `llm-model-cards/` | Intelligence | ARCH-06 owns profiles/prompts/model configuration and providers; ARCH-03 owns credential custody; ARCH-07 owns crypto mechanics |
| `github/`, `jira/` | Split by business capability | ARCH-04 catalog configuration/discovery, ARCH-05 dispatch/results/issue comments, ARCH-06 knowledge retrieval; each owns adapters it uses, Identity owns credentials. Run-item comment rendering already lives in `test-execution/adapters/issue-tracker`; `jira/` is now a plain ticket and comment transport shared by Execution and Intelligence until each context owns its adapter |
| `database/`, `storage/` | Platform | ARCH-07: generic persistence/storage mechanics, including the QA-report storage client; artifact and backup policy stays with business owners |
| `scheduler/` | Platform mechanisms | ARCH-07: task registration, discovery, scheduling and running; business job payload/policy/executor belongs to its context |
| `common/crypto/`, model-card crypto mechanics | Platform | ARCH-07 with ARCH-03/06: mechanics only; credential access decisions remain Identity |
| generic HTTP filters/interceptors, pagination, security headers | Platform / backend shared | ARCH-07: framework HTTP mechanics in Platform; only pure generic helpers in backend shared |
| `common/services/ai-response-guardrail.service.ts` | Intelligence | ARCH-06: AI-specific behavior is not a common utility |
| `common/gherkin.utils.ts` | Test Management | ARCH-04: catalog language behavior; execution consumers need an explicit capability/data contract, not a shared business helper |
| `common/normalize-name.ts` | Review in ARCH-07 | Keep only genuinely generic string mechanics shared; entity-specific validation remains in slices |
| `dashboards/`, `project-backups/`, `audit-log/` | Decision gates below | ARCH-07 coordinates; no blanket Platform relocation |
| `app.controller.ts`, `main.ts` | Retired (ARCH-08): health is Platform's technical controller, capabilities is the Intelligence `get-server-capabilities` slice; `main.ts` stays the entry point | `AppController` is gone. `main.ts` imports only `app.module`, `platform/public/**` and `identity/public/**`; the lint enforces it |

## Cross-cutting ownership decision gates

These decisions were explicitly open at ARCH-01 and are now implemented as recorded here. Their named issues own resolution, with the
listed context owners required to coordinate. Unrelated slices can migrate first;
affected relocation/contract PRs cannot merge until their gate is recorded here.
No capability is ownerless for migration coordination, and none is assigned to
Platform merely because several contexts use it.

| Gate | Accountable workstream | Required decision before affected migration merges |
| --- | --- | --- |
| D-01 dashboards | ARCH-07 with ARCH-04/05/03 | Assign dashboard layout/personalization and metric orchestration to a business owner. Separate catalog coverage from execution metrics and Identity permission decisions. Draw the actual dependency graph: placing orchestration in Test Management while it imports Execution, which already imports Management, is a prohibited cycle even with public contracts. Choose an acyclic composition/registration design before moving providers. |
| D-02 project backups | ARCH-07 with ARCH-03/04/05/06 | Assign backup/restore orchestration and persistence to a business owner; each participant owns export/restore of its own data. Agree transaction participation, ID remapping, FK/deletion ordering, storage compensation, and post-commit work. Avoid a new catch-all context or a Platform workflow querying all business repositories. |
| D-03 audit | ARCH-07 with ARCH-03/04/05/06 | Separate technical log delivery from business audit events, audit persistence/query ownership, actor lookup, and authorization. Agree a sink/query contract and dependency direction without bidirectional context imports. Preserve the existing distinction between best-effort audit and audit written inside business transactions. |
| D-04 credentials | ARCH-03 with ARCH-06/07 and integration consumers | Selected: Identity owns credential policy/interpretation and sealed payloads; configuration owners retain existing aggregate row persistence, including the opaque model-card payload in the same save. Consumers pass explicit authoritative security projections, not entities. Intelligence owns provider transport; Platform owns unchanged crypto mechanics. See [contract and transaction evidence](credential-custody-contract.md). No schema/row split or independent secret commit is introduced. |
| D-05 project-wide composition | ARCH-04 with ARCH-03/05/07 | Selected for listing/overview: Identity supplies membership IDs; Management selects its own projects and assembles the overview; Execution registers a plain-data reader with Management public ProjectExecutionOverviewRegistry. Existing independent query timing and lifecycle persistence/cascades remain unchanged. See [project contract](project-composition-contract.md). Definition format and GitHub catalog discovery are now Management-owned; Execution retains ref compilation and runtime YAML persistence. See [dispatch contract](job-plan-dispatch-contract.md). |

The [D-01–D-03 participant decision record](cross-cutting-catalog-participation-decisions.md)
selects the contract boundaries and assigns final coordinator ownership to ARCH-07.
ARCH-04 follow-up resolved catalog participation at these gates without relocating
whole coordinators: [dashboard/review](catalog-dashboard-review-contract.md),
[backup/restore](catalog-backup-participant-contract.md), and
[automation-health evidence](automation-health-evidence-contract.md). Identity actor
and membership participation is recorded in the
[Identity consumer contract](identity-directory-consumer-contract.md). Wider D-01,
D-02 and D-03 orchestration/storage relocation remains ARCH-07; these gates no longer
authorize runtime access to Identity or catalog internals from those consumers.

ARCH-07 implements the agreed cross-cutting split together with the business owners.
Record the selected owner, public contract, dependency graph, and transaction evidence
in the resolving PR and update this table. A gate is not permission for permanent
foreign repository access or for changing observable behavior.

## Public contracts and dependency directions

* Context internals are private. Cross-context synchronous access imports only the
  owner's `public/` capability/types, never its entity, repository, use case, internal
  service, adapter, or an internal type re-exported through a public barrel.
* Export the minimum required capability as a facade or explicit injection token
  plus data types. NestJS exports only approved public providers. Do not expose a
  repository, TypeORM entity, or SDK client just to simplify a consumer.
* Context modules may import another context's module solely for NestJS provider
  composition. This does not make that context's implementation a public API.
  Keep such imports visible for ARCH-02 validation. Do not hide module imports in
  a general barrel or suppress all dependencies from `*.module.ts` files.
* Business contexts may consume generic Platform capabilities. Platform and backend
  shared must not import business-context internals or own business policy. Generic
  task/metric registration may invert a dependency; the business module registers
  its implementation without making the infrastructure import that module.
* Test Execution consumes Test Management catalog contracts; Intelligence consumes
  agreed catalog and Identity contracts. Business contexts consume Identity access/
  credential contracts where needed. Identity must not query business repositories.
  Other edges require explicit agreement and a cycle check; the standard's diagram
  is conceptual, not an absolute hierarchy.
* No context cycle is permitted, including cycles made entirely of public imports.
  `forwardRef()` is not a solution. Redesign ownership or composition when both
  contexts need each other. Use events only for side effects outside the primary
  transaction; do not introduce an event bus for naturally synchronous work.

## Transaction and persistence preservation

ARCH-01 does not change the database schema, migrations, entity definitions, or
`database/database.config.ts`. Existing behavior includes:

| Existing workflow | Required migration coordination |
| --- | --- |
| `project-backups/project-backups.service.ts:restore` writes catalog, execution, Intelligence data, membership and dashboard/audit data in one `DataSource.transaction` | D-02 and all participating owners; preserve atomic DB rollback, ID remapping and dependency order; retain current object upload cleanup and post-transaction knowledge work rather than claiming object storage is atomic |
| `dashboards/dashboards.service.ts` locks `Project` and writes dashboards/audit in the same transaction | D-01/D-03/ARCH-04; retain project locking, revision conflict behavior and audit atomicity |
| `dashboards/metrics/test-case-health.service.ts` and `failure-trends.service.ts` use repeatable-read transactions over catalog/execution evidence | D-01/ARCH-04/05; agree a consistent public read capability without changing snapshot isolation |
| `test-runs/test-runs.service.ts` has transaction-scoped updates and pessimistic execution locks | ARCH-05 with ARCH-04 for catalog reads/snapshots; retain lock order, idempotency, execution identity and snapshot semantics |
| `test-cases/test-cases.service.ts` performs transactional creation/tag updates and `projects/projects.service.ts` exposes cross-context aggregate reads | ARCH-04 with ARCH-03/05; retain existing atomic boundaries and failure behavior, not a new transaction model for every operation |

For each operation, first record the current transaction boundary, isolation, locks,
failure behavior, and post-commit effects. The coordinating use case calls participant
public contracts synchronously; each participant accesses only its own repositories.
If participants must share a database transaction, agree a narrow, opaque transaction
scope backed by Platform, with owner-side binding to the same transaction manager.
The public API must not expose `EntityManager`, `QueryRunner`, repositories, or an
arbitrary SQL callback. This is guidance for a demonstrated need, not a requirement
to build a universal unit-of-work framework in ARCH-01.

If that contract is not ready, migrate the entire transactional operation together
or retain its existing legacy path under an explicit temporary exception. Do not
split it into independently committed calls. Inject a participant failure and verify
rollback/unchanged locking before replacing a transaction-sensitive legacy path.

TypeORM relation callbacks and central entity registration currently refer to classes
across future contexts. Preserve their metadata, FK/cascade behavior, table names,
and migration history. ARCH-02 must distinguish specific metadata/composition
exceptions from business repository access. The owning migrations must agree how to
remove relation imports (or explicitly approve narrowly scoped metadata exceptions)
before moving entities; public APIs never return those entity classes for convenience.

## Shared code

`backend/src/shared/` is reserved for small pure utilities, generic errors/types,
and framework-neutral primitives. It has no business or infrastructure imports.
Business helpers remain with their context; framework mechanisms belong in Platform.

The repository-root `shared/` is the existing `@testsaurus/shared` workspace consumed
by backend, frontend and MCP. Its current domain/API types are compatibility contracts,
not a second backend domain layer or permission to share repositories/entities.
Keep those exports and response envelopes compatible. Any relocation needs owner
agreement, consumer validation and temporary re-exports where necessary. ARCH-01
does not move or remove its existing types.

## Incremental PRs and temporary paths

1. After this foundation, ARCH-03–07 may migrate concurrently. Agree public contract
   shapes, transaction participants and shared-file ownership before dependent PRs
   merge. ARCH-02 tooling can progress alongside them using these conventions.
2. Extract one operation at a time. The owning context registers the migrated
   controller/use case. Keep exactly one active handler for every existing route
   and preserve method, URL, DTO validation, auth metadata, status, and envelope.
3. Context migrations own removal of their legacy services/modules and temporary
   re-exports. Avoid importing an entire legacy module into multiple new contexts
   or registering a controller twice just to make the target tree look complete.
4. ARCH-02 owns the precise violation baseline: each exception needs its affected
   imports/workflow, reason, owner issue and removal condition. The ownership map
   here is migration planning, not a blanket allowlist or an enforcement tool.
5. ARCH-08 removed residual compatibility paths and legacy root imports after
   ARCH-02–07 finished. AppModule composes only the five context modules.

| Temporary surface | Status |
| --- | --- |
| Existing flat business/technology modules in AppModule | Removed in ARCH-08. `AppModule` imports only the five context modules; infrastructure is composed by `PlatformModule`, and scheduled, coverage and backup providers by `TestManagementModule` |
| Guards/scopes under `common/` | Removed. Identity owns them; `common/` is no longer a valid source root |
| Cross-context repository/service use and TypeORM relation imports | Service and repository use is gone. The remaining 21 TypeORM relation-callback imports and 45 central entity-registry imports are approved exact metadata exceptions; see the [ARCH-08 progress record](arch-08-progress.md) |
| Backup/dashboard/audit direct data access | Closed. Backups are Management slices over participants that Execution and Intelligence register from their own modules, dashboards and review are Execution slices, and audit is an Identity slice |
| Legacy database registry and scheduler HTTP authorization | The database registry remains as approved exact metadata exceptions. Scheduler authorization is Identity's; task discovery stays in Platform; partial-failure results use Platform `PartialTaskFailureError` and historical replay helpers are frozen locally |
| Six disposable PostgreSQL fixture imports | Retained as approved exact exceptions, at the dashboard specs' current paths |

## Validation for migration PRs

Run `npm run build:backend`, `npm run typecheck --workspace=backend`, and relevant
`npm run test:backend -- <spec-path>` suites. Run ARCH-02's local/CI architecture check
when implemented; ARCH-01 does not claim a boundary validator already exists.
For shared-export changes, also validate affected frontend/shared/MCP consumers.

Use unit tests for slice behavior and policies, integration tests for database,
auth, adapters and context contracts, and E2E coverage for critical flows. Compare
affected route registration/contracts and perform a configured startup smoke check.
Report skipped external-service tests explicitly; mocked/isolated Nest startup is
not evidence of full PostgreSQL/storage/AI startup. Preserve existing migrations;
do not run them against a developer database merely to validate a directory change.
