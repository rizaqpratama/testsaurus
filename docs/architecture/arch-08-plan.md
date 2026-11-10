# ARCH-08 plan: finalize AppModule and architecture compliance

Issue: [#169](https://github.com/rizaqpratama/testsaurus/issues/169).
Branch: `refactor/arch-08-app-module-compliance`, cut from
`origin/refactor/arch-07-platform-shared` at `b442e61e`. ARCH-07 (#168, PR #238)
is still open, so this branch stacks on it. Open PRs against
`refactor/arch-07-platform-shared` until #238 merges, then rebase onto
`release/refactor-hexagon-arch`.

The [approved standard](testsaurus-backend-architecture-standard.md) (§§13,
15–17, 21, 23–25) and the [conventions](backend-architecture-conventions.md)
are binding. Every step preserves behavior: routes, auth metadata, DTO
validation, status codes, `{ data, meta }` envelopes, persistence, transactions
and locks stay the same.

## Starting state (measured on `b442e61e`)

- `AppModule` imports the five context modules, then eight more:
  `ConfigModule.forRoot`, `CacheModule.register`, `QaReportsStorageModule`,
  `DatabaseModule`, `SchedulerModule`, `AutomationHealthCheckModule`,
  `CoverageReportingModule` and `ProjectBackupsModule`. It also holds two
  cross-context registration factories (automation-health evidence and backup
  participants) and `AppController`.
- `AppController` (`/health`, `/api/v1/capabilities`) imports
  `intelligence/domain/embedding/semantic-search.service`. Lint does not catch
  this because root files have no owner.
- `main.ts` imports `platform/http/*` internals instead of `platform/public`.
- Context module graph is acyclic: Management → Identity, Platform; Execution →
  Management, Identity, Platform; Intelligence → Management, Identity, Platform;
  Identity → Platform. Nothing imports Execution or Intelligence. No
  `forwardRef`.
- `cycle-exceptions.json`, `cycle-edge-exceptions.json` and
  `legacy-operation-exceptions.json` are empty. `exceptions.json` has 72 entries:
  45 for the central entity registry (`platform/database/database.config.ts`),
  21 for cross-context TypeORM relations, and 6 for disposable PostgreSQL
  fixtures in `test-execution/dashboards/**`.
- Three areas still group several operations behind a service instead of using
  one slice per operation:
  - `test-management/features/manage-project-backups` (6 handlers) plus
    `test-management/backup/` (`ProjectBackupsService`, executor, module).
  - `test-execution/features/manage-review` (6 handlers) plus `review.service.ts`.
  - `test-execution/features/manage-dashboards` (12 handlers) plus
    `test-execution/dashboards/` (`DashboardsService` and metric services).
- `get-test-case`, `search-test-cases` and `list-test-run-report-tree` expose
  several routes over one use case. These are route variants of one operation.
  Record them as reviewed and leave them unchanged.
- Nest `exports` include internal providers that no other context consumes,
  for example Intelligence exporting `EmbeddingService`,
  `SemanticSearchService`, `EMBEDDING_PROVIDER` and `LlmChatModelFactory`.
- Toolchain on this branch: yarn 4 (`yarn.lock`, `packageManager:
  yarn@4.10.3`), not npm. Docker is available for PostgreSQL suites and `e2e/`.

## Decisions taken for this plan

These were decided while the project owner was away. Revisit any of them in
review if needed.

1. **Health moves to Platform.** The `isPublic` metadata key moves to
   `platform/public`. Identity's `SkipAuth` keeps its name, signature and key
   value (`'isPublic'`) and imports the key from Platform, so the guard behaves
   exactly as before. Platform must not import Identity.
2. **Capabilities becomes an Intelligence slice:**
   `intelligence/features/get-server-capabilities/`. Same path
   (`/api/v1/capabilities`), same default auth (not public) and same response
   (`{ semanticSearch: boolean }`). Do not add a generic capability registry,
   because there is only one capability (§23, premature abstraction).
3. **Registrations move to the participants' own modules.** Execution and
   Intelligence each register their backup participant. Execution registers its
   health reader. Management registers Identity's audit reader, which is
   allowed because Management → Identity public is permitted. Split
   `register(a, b)` into one method per participant. Keep the "already
   registered" and "not registered" guards and the coordinator's restore order.
4. **Root infrastructure moves into `PlatformModule`.** This covers
   `ConfigModule.forRoot({ isGlobal: true })`,
   `CacheModule.register({ isGlobal: true })`, `DatabaseModule`,
   `SchedulerModule` and the global `QaReportsStorageModule`.
5. **Management's scheduled, coverage and backup providers fold into
   `TestManagementModule`.** Merge their providers directly and delete the three
   modules. If a spec or bootstrap ordering needs isolation, use an internal
   sub-module that does **not** import `TestManagementModule`, so no cycle is
   created.
6. **Keep `useGlobal*` in `main.ts`.** Only switch its imports to
   `platform/public`. Moving to `APP_INTERCEPTOR`/`APP_FILTER` would change
   ordering and DI semantics.
7. **TypeORM metadata exceptions stay for now.** All 66 entries stay (45
   registry, 21 relations). Removing the relations changes FK, join and cascade
   metadata, which is out of scope as a schema change made only for package
   structure. Replacing the central registry (`autoLoadEntities` or globs) is a
   possible follow-up PR, and only with a proven entity-metadata equivalence
   test. Record both groups in the progress doc as **remaining exceptions
   pending architectural approval**, with a rationale for each. Do not mark them
   approved. (The project owner approved them on 2026-11-09 after implementation.)
8. **Commits and PRs:** the implementation run makes no commits, pushes or PRs.
   Group the work into the phases below so it can be split into incremental PRs.

## Phases (each phase is one PR)

### Phase 0: Baseline

Run `yarn install` at the repo root. Before changing anything, capture:

- the route inventory and startup evidence (`backend/scripts/validate-arch01-startup.cjs`),
- `yarn workspace testsaurus-backend architecture:check` and `test:architecture`,
- backend build, typecheck and tests,
- the root `yarn typecheck`.

Record pre-existing failures so they are not attributed to ARCH-08.

### Phase 1: AppModule composes only the five contexts

- Apply decisions 1–6. `app.module.ts` becomes the §15 target: imports
  `PlatformModule`, `IdentityModule`, `TestManagementModule`,
  `TestExecutionModule` and `IntelligenceModule`, with no providers or
  controllers.
- Delete `app.controller.ts` and move `app.controller.spec.ts` coverage to the
  new health and capabilities slices.
- Lint: give root files an owner rule.
  - `app.module.ts` may import only the five context root modules.
  - `main.ts` may import only `app.module`, `platform/public/**` and
    `identity/public/**` (for the Swagger scope names).
  - Add a `boundaries.test.mjs` case asserting that AppModule's `imports` array
    is exactly the five modules.
- Gate: the route inventory, auth metadata and responses for `/health` and
  `/api/v1/capabilities` are unchanged, and configured startup passes. Also
  verify that backup export/restore and automation-health checks still find
  their registered participants.

### Phase 2: Remove obsolete wiring and compatibility paths

- Trim every context module's `exports` to approved `public/` providers that an
  importing module consumes. Check specs that build testing modules.
- Retire legacy-root machinery in `backend/architecture/legacy-ownership.mjs`:
  `common/` classification, the `legacyRoots` map and the empty
  `ownershipGates`. Only the five contexts, `shared/` and the named root files
  stay valid sources. Unknown or retired roots must keep failing closed. Keep
  the controller-method structural check (`legacy-operations.mjs`) as a guard
  for new non-slice controllers, and rename it if the "legacy" wording
  misleads.
- Update `backend/architecture/README.md` to match.

### Phase 3: Vertical slices for backups (D-02, Test Management)

- Split `manage-project-backups` into one slice per operation:
  `list-project-backups`, `create-project-backup`, `delete-project-backup`,
  `download-project-backup`, `validate-project-backup-restore` and
  `restore-project-backup`.
- Promote the coordinator, archive format, restore ordering and compensation
  that the slices share into `test-management/domain/backup/`. The scheduled
  executor becomes an adapter, or an executor slice like
  `cleanup-hung-github-builds`.
- Delete `test-management/backup/`.
- Gate: `backend/test/catalog-backup.postgres.spec.ts`, the backup round-trip
  and rollback suites, and e2e `backup-restore.spec.ts` and
  `scheduled-backup.spec.ts` all pass.

### Phase 4: Vertical slices for review (D-01 review, Test Execution)

- Split `manage-review` into six slices: run review, run invalid Gherkin,
  promote run, list anomaly queue, list anomaly case runs and promote stale
  cases.
- Keep repeatable-read snapshots, case and run locks, the audit insert and
  post-commit cache handling together in a shared `domain/review/` collaborator.
- Gate: the 28-test PostgreSQL review suite (including concurrent promotion and
  audit rollback) and e2e `dashboard-review.spec.ts` pass.

### Phase 5: Vertical slices for dashboards (D-01, Test Execution)

- Split `manage-dashboards` (12 handlers) into slices. Move
  `test-execution/dashboards/` into `domain/dashboards/` for the shared entity,
  access policy, widget registry, validation, backup mapping and metrics.
- Preserve project write locks, revision conflicts, default and private
  visibility, repeatable-read metric snapshots and audit atomicity.
- Move the 6 fixture exceptions to the new exact spec paths. Do not widen them.
- Gate: the dashboards, failure-trends, test-case-health and filter-pie
  persistence suites and e2e `dashboard-review.spec.ts` pass.

### Phase 6: Compliance evidence and closure

- Write `docs/architecture/arch-08-progress.md` with:
  - the final AppModule,
  - the context dependency graph,
  - the exception inventory, grouped, each with its rationale and approval
    status,
  - per-phase file lists,
  - validation results.
- Update the conventions doc rows that still say "pending ARCH-08" and its
  temporary-surfaces table.
- Validate:
  - backend: `architecture:check`, `test:architecture`, build, typecheck and
    full tests,
  - the root `yarn typecheck`,
  - frontend, shared and MCP builds only if exports changed (they should not),
  - the two-revision startup and route comparison against `b442e61e`,
  - PostgreSQL suites,
  - `e2e/` with Docker.

  Report anything skipped or unavailable explicitly. A skipped smoke spec does
  not count as evidence.

## Out of scope

New features, schema changes, removing TypeORM relations, redesigning a
context, changing the standard, `forwardRef`, blanket exceptions, and cleaning
up the outdated npm/module listing in `AGENTS.md`.
