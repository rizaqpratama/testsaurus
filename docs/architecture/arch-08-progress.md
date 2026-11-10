# ARCH-08 progress: AppModule and architecture compliance

Issue [#169](https://github.com/rizaqpratama/testsaurus/issues/169). Plan:
[arch-08-plan.md](arch-08-plan.md). Branch `refactor/arch-08-app-module-compliance`,
stacked on `refactor/arch-07-platform-shared` at `b442e61e`. The work is committed as one
commit per PR-sized step: Phases 1 and 2 together, then Phases 3, 4 and 5, then this record.

All six phases are done. No phase was reverted. Every route keeps its method, URL,
guards, scopes, `SkipAuth` metadata, DTO validation, status codes and
`{ data, meta }` envelope: the two-revision startup comparison reports the same 238
routes and a byte-identical OpenAPI document after every phase.

## Final AppModule

```ts
@Module({
  imports: [PlatformModule, IdentityModule, TestManagementModule, TestExecutionModule, IntelligenceModule],
})
export class AppModule {}
```

No providers, controllers or exports. `app.controller.ts` is deleted. The lint and a
`boundaries.test.mjs` case enforce it: `app.module.ts` may import only `@nestjs/*` and the
five context root modules, and its `@Module` has exactly the key `imports`.
`main.ts` may import only `app.module`, `platform/public/**` and `identity/public/**`.

## Context composition and dependency graph

Generated from `backend/architecture/check-cycles.mjs` (`collectContextEdges`) on the final
tree. It is acyclic, with no `forwardRef`, and the cycle and edge-cycle inventories are empty.

| Context | Depends on |
| --- | --- |
| Platform | nothing |
| Identity | Platform |
| Test Management | Identity, Platform |
| Test Execution | Test Management, Identity, Platform |
| Intelligence | Test Management, Identity, Platform |

Nothing imports Test Execution or Intelligence. Cross-context imports go through the owner's
`public/` contract; each dependent context also imports the owner's root module for Nest composition.

Composition after ARCH-08:

- `PlatformModule` (global) imports `ConfigModule.forRoot({ isGlobal: true })`,
  `CacheModule.register({ isGlobal: true })`, `DatabaseModule`, `SchedulerModule` and the
  global `QaReportsStorageModule`, and owns `HealthController`.
- `TestManagementModule` registers the coverage and automation-health executors, the
  automation-health payload policy, both schedule bootstraps, the backup slices and
  `domain/backup/`, and the audit reader for automation-health evidence.
  `AutomationHealthCheckModule`, `CoverageReportingModule` and `ProjectBackupsModule` are deleted.
- `TestExecutionModule` registers its own backup participant and its own automation-health
  reader, plus the review and dashboard slices.
- `IntelligenceModule` registers its own backup participant and owns `GET /capabilities`.
- Nest `exports` carry only providers another context's module injects. Execution and
  Intelligence export nothing; Platform no longer re-exports `SchedulerModule`; Identity no
  longer exports `IdentityAuditActorsFacade`; Management no longer exports
  `CatalogMaintenanceFacade`.

## Decisions from the plan

1. Health moved to Platform (`platform/http/health.controller.ts`). The `isPublic` key moved
   to `platform/public/public-route.ts`; `SkipAuth` keeps its name, signature and value, and
   `AuthGuard` reads the key from Platform.
2. Capabilities is `intelligence/features/get-server-capabilities/` with the same path, default
   (authenticated) access and `{ semanticSearch: boolean }` response. No capability registry.
3. Registrations moved to the participants' own modules. `ProjectBackupParticipants` and
   `AutomationHealthEvidenceRegistry` now have one method per participant
   (`registerExecution`, `registerIntelligence`, `registerAudit`), each with its own "already
   registered" guard, and the "not registered" guards and restore order are unchanged.
4. Root infrastructure moved into `PlatformModule`.
5. Management's scheduled, coverage and backup providers folded into `TestManagementModule`.
   No internal sub-module was needed, so no cycle exists.
6. `useGlobal*` stay in `main.ts`; only its imports changed.
7. TypeORM metadata exceptions kept (see below).
8. No commits, pushes or PRs.

### Where an implementation detail differs from the plan, and why

- `main.ts` obtains the HTTP implementations from `platform/public/http-behavior.ts` (four small
  factories). Re-exporting `platform/http` classes from `public/` is exactly what the boundary
  lint forbids, and moving the files would have emptied `platform/http`. Behavior is identical:
  the same `new TransformInterceptor()`, `new HttpExceptionFilter()` and header middleware.
- The lint allows a Platform controller only as `platform/http/*.controller.ts`
  (technical endpoints); `platform/features/` stays forbidden.
- Phase 2 renamed `legacy-ownership.mjs` to `source-ownership.mjs` and `legacy-operations.mjs`
  to `controller-operations.mjs`. The empty `legacy-operation-exceptions.json` is deleted: with
  every route already a slice there is nothing to grandfather, so the check now has no exception
  inventory and fails on any HTTP operation outside `<context>/features/<slice>/`
  (or `platform/http/*.controller.ts`).
- Phase 5: the `dashboards.persistence.spec.ts` suite exercises six slices at once. A domain
  file cannot import features and a slice cannot import a sibling, so it sits at
  `src/test-execution/dashboards.persistence.spec.ts` (context root) and its four fixture
  exceptions moved to that exact path. The review PostgreSQL suite moved to
  `backend/test/review.persistence.spec.ts` for the same reason; it carries no exception.
- Phase 5 kept the dashboard request DTO classes inside their controller files with their
  original names (`CreateDashboardDto`, `SaveDashboardDto`, `RevisionDto`, `PreferenceDto`,
  `BatchDto`). The Swagger plugin only documents properties of `*.dto.ts` files, so a rename or
  a `.dto.ts` file would have changed the published OpenAPI. `SaveDashboardDto` declares its
  properties in the order the inherited version validated them, so error order is unchanged.
- Every moved controller sets `@ApiTags` and `@ApiOperation({ operationId, summary })` to the
  pre-split values (`AppController_health`, `ProjectBackupsController_list`,
  `ReviewController_runReview`, `DashboardsController_save`, ...). A unit spec per family asserts
  them.
- Scheduled-backup executor is an adapter (`test-management/adapters/project-backup.executor.ts`),
  like the coverage and health executors, over the shared `ProjectBackupCreation`.
- The unused private `safeName` helper of the old backup service was not carried over. Logger
  contexts `ProjectBackupsService` and `ReviewService` are kept so log filters keep working.

## New slices

25 operations became slices.

- Test Management backups (6): `list-project-backups`, `create-project-backup`,
  `delete-project-backup`, `download-project-backup`, `validate-project-backup-restore`,
  `restore-project-backup`. Shared in `domain/backup/`: `ProjectBackupArchive` (ZIP format,
  repeatable-read snapshot, bundle load), `ProjectBackupValidation`, `ProjectBackupCreation`
  (record lifecycle, upload, scheduled retention), `ProjectBackupRestoreCoordinator` (the one
  transaction, restore order, upload compensation, post-commit knowledge work).
- Test Execution review (6): `list-test-run-review-cases`, `list-test-run-invalid-gherkin-cases`,
  `promote-test-run-review-cases`, `list-review-anomaly-cases`, `list-review-anomaly-case-runs`,
  `promote-stale-review-cases`. Shared in `domain/review/`: `ReviewCases` (snapshot read),
  `ReviewPromotion` (case and run locks, audit insert, post-commit cache handling), the
  membership SQL, `ReviewQueryDto`, queue parsing.
- Test Execution dashboards (12): `list-dashboards`, `create-dashboard`, `get-dashboard`,
  `save-dashboard`, `reset-dashboard`, `delete-dashboard`, `select-dashboard`,
  `list-dashboard-widget-catalog`, `get-dashboard-widget-data`,
  `list-test-case-health-scenarios`, `list-failure-trend-ranking`,
  `list-failure-trend-contributors`. `test-execution/dashboards/` moved to
  `domain/dashboards/` (entity, access policy, widget registry, validation, backup mapping,
  metrics). `DashboardRecords` holds the project write lock, visibility, name and revision
  rules and the shared edit skeleton (lock, permission, schema and revision checks, change,
  uniqueness, revision bump, write, audit for the shared default); save and reset each supply
  their own change.
- Intelligence (1): `get-server-capabilities`.

Reviewed and left unchanged, as planned: `get-test-case`, `search-test-cases` and
`list-test-run-report-tree` expose several routes over one use case. They are route variants
of one operation, not grouped operations.

## Remaining architecture exceptions

`backend/architecture/exceptions.json` still has 72 exact entries. **The project owner approved
all three groups on 2026-11-09 during ARCH-08 review**, on the rationale and removal conditions
below. The approval covers these exact entries only; a new entry still needs its own approval.
Nothing was widened or globbed, and nothing was
removed (every import is still present). Nine entries were re-pointed to the dashboard files'
new exact paths in Phase 5 (the registry import, two entity relations, four dashboard fixture
imports and two health fixture imports).

| Group | Count | What it permits | Rationale | Removal condition |
| --- | --- | --- | --- | --- |
| Central TypeORM entity registry | 45 | `platform/database/database.config.ts` imports one entity class per entry (Management 10, Identity 5, Execution 20, Intelligence 10) into `DATABASE_ENTITIES` | The connection needs every entity class and cannot import contexts through `public/`. Metadata-only: lint rejects any repository lookup or runtime use | Replace the array with `autoLoadEntities` or per-context registration, together with a test that proves the entity metadata is equivalent |
| TypeORM relation callbacks | 21 | An entity imports another context's entity for `@ManyToOne`, `@OneToMany` or `@JoinColumn` and type annotations: Execution 14, Intelligence 5, Management 1, Identity 1 | Removing them changes FK, join and cascade metadata, which is a schema change made only for package structure | Replace relations with plain FK columns, as a separate approved schema change with migrations |
| Disposable PostgreSQL fixtures | 6 | `src/test-execution/dashboards.persistence.spec.ts` (4: `AuditLog`, `User`, `Project`, the `CreateDashboards` migration) and `src/test-execution/domain/dashboards/metrics/test-case-health.persistence.spec.ts` (2: `TestCase`, the `IndexTestCaseHealthEvidence` migration) | Test-only schemas for opt-in disposable databases need the production entities and migrations they mirror | Drive the fixtures from owner public contracts, or build them from the migrations alone |

The 21 relation entries: `test-management/domain/cucumber-migration-skip.entity.ts` -> `User`;
`identity/domain/audit-log.entity.ts` -> `./user.entity`; `intelligence`
`ai-chat-session` -> `Project`, `User`; `generation-profile`, `knowledge-document` -> `Project`;
`llm-model-card` -> `User`; `test-execution` `dashboard` -> `User`, `Project`;
`project-automation-failure-rate-snapshot`, `project-automation-reporting-settings`,
`project-dashboard-automation-test-run`, `project-google-chat-notification-settings` -> `Project`;
`test-run-automation-config` -> `TestSuiteWorkflow`; `test-run-configured-test-case`,
`test-run-item`, `test-run-snapshot` -> `TestCase`; `test-run` -> `Project`,
`TestSuiteWorkflow`, `TestSuite`; `test-run-archival-policy` -> Platform `Schedule`.

Empty and must stay empty: `cycle-exceptions.json`, `cycle-edge-exceptions.json`.
Deleted: `legacy-operation-exceptions.json` (there is no longer a controller exception inventory).

## Changed files per phase

Each file is listed under the phase that first changed it. Several files were edited by more
than one phase; the table after the lists says which hunks belong to which phase. Deleted and
added files are working-tree changes; renames show as a delete plus an add until staged.
`git add -p` splits the shared files.

### Phase 1: AppModule composes only the five contexts

- modified: `backend/architecture/boundaries.test.mjs`
- modified: `backend/architecture/eslint-plugin.mjs`
- deleted: `backend/architecture/legacy-ownership.mjs`
- deleted: `backend/src/app.controller.spec.ts`
- deleted: `backend/src/app.controller.ts`
- modified: `backend/src/app.module.ts`
- modified: `backend/src/identity/public/auth.guard.ts`
- modified: `backend/src/identity/public/skip-auth.decorator.ts`
- added: `backend/src/intelligence/features/get-server-capabilities/get-server-capabilities.controller.ts`
- added: `backend/src/intelligence/features/get-server-capabilities/get-server-capabilities.spec.ts`
- added: `backend/src/intelligence/features/get-server-capabilities/get-server-capabilities.use-case.ts`
- modified: `backend/src/intelligence/intelligence.module.ts`
- modified: `backend/src/main.ts`
- added: `backend/src/platform/http/health.controller.spec.ts`
- added: `backend/src/platform/http/health.controller.ts`
- modified: `backend/src/platform/platform.module.ts`
- added: `backend/src/platform/public/http-behavior.ts`
- added: `backend/src/platform/public/public-route.ts`
- modified: `backend/src/test-execution/features/serve-test-run-artifact/serve-test-run-artifact.spec.ts`
- modified: `backend/src/test-execution/test-execution.module.ts`
- deleted: `backend/src/test-management/automation-health-check.module.ts`
- deleted: `backend/src/test-management/backup/project-backups.module.ts`
- deleted: `backend/src/test-management/coverage-reporting.module.ts`
- modified: `backend/src/test-management/public/automation-health-evidence.registry.spec.ts`
- modified: `backend/src/test-management/public/automation-health-evidence.registry.ts`
- added: `backend/src/test-management/public/project-backup-participants.spec.ts`
- modified: `backend/src/test-management/public/project-backup-participants.ts`
- modified: `backend/src/test-management/test-management.module.ts`
- modified: `backend/test/catalog-backup.postgres.spec.ts`
- modified: `backend/test/execution-catalog.postgres.spec.ts`
- modified: `backend/test/identity-composition.spec.ts`

### Phase 2: obsolete wiring and compatibility paths

- modified: `backend/architecture/README.md`
- modified: `backend/architecture/check-cycles.mjs`
- added: `backend/architecture/controller-operations.mjs`
- deleted: `backend/architecture/legacy-operation-exceptions.json`
- deleted: `backend/architecture/legacy-operations.mjs`
- modified: `backend/architecture/lint.mjs`
- added: `backend/architecture/source-ownership.mjs`
- modified: `backend/src/identity/identity.module.ts`

### Phase 3: backups

- added: `backend/src/test-management/adapters/project-backup.executor.spec.ts`
- added: `backend/src/test-management/adapters/project-backup.executor.ts`
- deleted: `backend/src/test-management/backup/project-backup-executor.ts`
- deleted: `backend/src/test-management/backup/project-backups.service.spec.ts`
- deleted: `backend/src/test-management/backup/project-backups.service.ts`
- added: `backend/src/test-management/domain/backup/project-backup-archive.ts`
- added: `backend/src/test-management/domain/backup/project-backup-creation.spec.ts`
- added: `backend/src/test-management/domain/backup/project-backup-creation.ts`
- added: `backend/src/test-management/domain/backup/project-backup-project.ts`
- added: `backend/src/test-management/domain/backup/project-backup-restore.spec.ts`
- added: `backend/src/test-management/domain/backup/project-backup-restore.ts`
- added: `backend/src/test-management/domain/backup/project-backup-validation.ts`
- added: `backend/src/test-management/features/create-project-backup/create-project-backup.controller.ts`
- added: `backend/src/test-management/features/create-project-backup/create-project-backup.use-case.ts`
- added: `backend/src/test-management/features/delete-project-backup/delete-project-backup.controller.ts`
- added: `backend/src/test-management/features/delete-project-backup/delete-project-backup.use-case.spec.ts`
- added: `backend/src/test-management/features/delete-project-backup/delete-project-backup.use-case.ts`
- added: `backend/src/test-management/features/download-project-backup/download-project-backup.controller.ts`
- added: `backend/src/test-management/features/download-project-backup/download-project-backup.use-case.spec.ts`
- added: `backend/src/test-management/features/download-project-backup/download-project-backup.use-case.ts`
- added: `backend/src/test-management/features/list-project-backups/list-project-backups.controller.ts`
- added: `backend/src/test-management/features/list-project-backups/list-project-backups.use-case.spec.ts`
- added: `backend/src/test-management/features/list-project-backups/list-project-backups.use-case.ts`
- deleted: `backend/src/test-management/features/manage-project-backups/manage-project-backups.controller.ts`
- added: `backend/src/test-management/features/restore-project-backup/restore-project-backup.controller.ts`
- added: `backend/src/test-management/features/restore-project-backup/restore-project-backup.use-case.spec.ts`
- added: `backend/src/test-management/features/restore-project-backup/restore-project-backup.use-case.ts`
- added: `backend/src/test-management/features/validate-project-backup-restore/validate-project-backup-restore.controller.ts`
- added: `backend/src/test-management/features/validate-project-backup-restore/validate-project-backup-restore.use-case.spec.ts`
- added: `backend/src/test-management/features/validate-project-backup-restore/validate-project-backup-restore.use-case.ts`
- modified: `backend/test/dashboard-backup-integration.spec.ts`
- added: `backend/test/project-backup-controllers.spec.ts`

### Phase 4: review

- added: `backend/src/test-execution/domain/review/review-cases.spec.ts`
- added: `backend/src/test-execution/domain/review/review-cases.ts`
- added: `backend/src/test-execution/domain/review/review-promotion.spec.ts`
- added: `backend/src/test-execution/domain/review/review-promotion.ts`
- added: `backend/src/test-execution/domain/review/review-query.dto.spec.ts`
- added: `backend/src/test-execution/domain/review/review-query.dto.ts`
- added: `backend/src/test-execution/domain/review/review-queue.ts`
- added: `backend/src/test-execution/domain/review/review.sql.ts`
- added: `backend/src/test-execution/features/list-review-anomaly-case-runs/list-review-anomaly-case-runs.controller.ts`
- added: `backend/src/test-execution/features/list-review-anomaly-case-runs/list-review-anomaly-case-runs.use-case.ts`
- added: `backend/src/test-execution/features/list-review-anomaly-cases/list-review-anomaly-cases.controller.ts`
- added: `backend/src/test-execution/features/list-review-anomaly-cases/list-review-anomaly-cases.use-case.ts`
- added: `backend/src/test-execution/features/list-test-run-invalid-gherkin-cases/list-test-run-invalid-gherkin-cases.controller.ts`
- added: `backend/src/test-execution/features/list-test-run-invalid-gherkin-cases/list-test-run-invalid-gherkin-cases.use-case.spec.ts`
- added: `backend/src/test-execution/features/list-test-run-invalid-gherkin-cases/list-test-run-invalid-gherkin-cases.use-case.ts`
- added: `backend/src/test-execution/features/list-test-run-review-cases/list-test-run-review-cases.controller.ts`
- added: `backend/src/test-execution/features/list-test-run-review-cases/list-test-run-review-cases.use-case.ts`
- deleted: `backend/src/test-execution/features/manage-review/review-query.dto.ts`
- deleted: `backend/src/test-execution/features/manage-review/review.controller.spec.ts`
- deleted: `backend/src/test-execution/features/manage-review/review.controller.ts`
- deleted: `backend/src/test-execution/features/manage-review/review.persistence.spec.ts`
- deleted: `backend/src/test-execution/features/manage-review/review.service.spec.ts`
- deleted: `backend/src/test-execution/features/manage-review/review.service.ts`
- deleted: `backend/src/test-execution/features/manage-review/review.sql.ts`
- added: `backend/src/test-execution/features/promote-stale-review-cases/promote-stale-review-cases.controller.ts`
- added: `backend/src/test-execution/features/promote-stale-review-cases/promote-stale-review-cases.use-case.ts`
- added: `backend/src/test-execution/features/promote-test-run-review-cases/promote-test-run-review-cases.controller.ts`
- added: `backend/src/test-execution/features/promote-test-run-review-cases/promote-test-run-review-cases.use-case.ts`
- added: `backend/test/review-controllers.spec.ts`
- added: `backend/test/review.persistence.spec.ts`

### Phase 5: dashboards

- modified: `backend/architecture/exceptions.json`
- modified: `backend/src/platform/database/database.config.ts`
- added: `backend/src/test-execution/dashboards.persistence.spec.ts`
- deleted: `backend/src/test-execution/dashboards/dashboard-access.policy.spec.ts`
- deleted: `backend/src/test-execution/dashboards/dashboard-access.policy.ts`
- deleted: `backend/src/test-execution/dashboards/dashboard-backup.spec.ts`
- deleted: `backend/src/test-execution/dashboards/dashboard-backup.ts`
- deleted: `backend/src/test-execution/dashboards/dashboard.entity.ts`
- deleted: `backend/src/test-execution/dashboards/dashboards.persistence.spec.ts`
- deleted: `backend/src/test-execution/dashboards/dashboards.service.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/error-rate.metric.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/error-rate.metric.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/failure-trends.metric.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/failure-trends.metric.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/failure-trends.persistence.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/failure-trends.service.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/scenario-execution-policy.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-filter-pie.metric.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-filter-pie.metric.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-filter-pie.persistence.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-health.metric.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-health.metric.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-health.persistence.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-health.service.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-case-health.service.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-coverage.metric.spec.ts`
- deleted: `backend/src/test-execution/dashboards/metrics/test-coverage.metric.ts`
- deleted: `backend/src/test-execution/dashboards/widget-validation.ts`
- deleted: `backend/src/test-execution/dashboards/widget.registry.spec.ts`
- deleted: `backend/src/test-execution/dashboards/widget.registry.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard-access.policy.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard-access.policy.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard-backup.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard-backup.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard-records.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard-records.ts`
- added: `backend/src/test-execution/domain/dashboards/dashboard.entity.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/error-rate.metric.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/error-rate.metric.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/failure-trends.metric.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/failure-trends.metric.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/failure-trends.persistence.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/failure-trends.service.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/scenario-execution-policy.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-filter-pie.metric.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-filter-pie.metric.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-filter-pie.persistence.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-health.metric.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-health.metric.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-health.persistence.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-health.service.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-case-health.service.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-coverage.metric.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/metrics/test-coverage.metric.ts`
- added: `backend/src/test-execution/domain/dashboards/widget-validation.ts`
- added: `backend/src/test-execution/domain/dashboards/widget.registry.spec.ts`
- added: `backend/src/test-execution/domain/dashboards/widget.registry.ts`
- added: `backend/src/test-execution/features/create-dashboard/create-dashboard.controller.ts`
- added: `backend/src/test-execution/features/create-dashboard/create-dashboard.use-case.ts`
- added: `backend/src/test-execution/features/delete-dashboard/delete-dashboard.controller.ts`
- added: `backend/src/test-execution/features/delete-dashboard/delete-dashboard.use-case.ts`
- added: `backend/src/test-execution/features/get-dashboard-widget-data/get-dashboard-widget-data.controller.ts`
- added: `backend/src/test-execution/features/get-dashboard-widget-data/get-dashboard-widget-data.use-case.ts`
- added: `backend/src/test-execution/features/get-dashboard/get-dashboard.controller.ts`
- added: `backend/src/test-execution/features/get-dashboard/get-dashboard.use-case.ts`
- added: `backend/src/test-execution/features/list-dashboard-widget-catalog/list-dashboard-widget-catalog.controller.ts`
- added: `backend/src/test-execution/features/list-dashboard-widget-catalog/list-dashboard-widget-catalog.use-case.ts`
- added: `backend/src/test-execution/features/list-dashboards/list-dashboards.controller.ts`
- added: `backend/src/test-execution/features/list-dashboards/list-dashboards.use-case.ts`
- added: `backend/src/test-execution/features/list-failure-trend-contributors/list-failure-trend-contributors.controller.ts`
- added: `backend/src/test-execution/features/list-failure-trend-contributors/list-failure-trend-contributors.use-case.spec.ts`
- added: `backend/src/test-execution/features/list-failure-trend-contributors/list-failure-trend-contributors.use-case.ts`
- added: `backend/src/test-execution/features/list-failure-trend-ranking/list-failure-trend-ranking.controller.ts`
- added: `backend/src/test-execution/features/list-failure-trend-ranking/list-failure-trend-ranking.use-case.spec.ts`
- added: `backend/src/test-execution/features/list-failure-trend-ranking/list-failure-trend-ranking.use-case.ts`
- added: `backend/src/test-execution/features/list-test-case-health-scenarios/list-test-case-health-scenarios.controller.ts`
- added: `backend/src/test-execution/features/list-test-case-health-scenarios/list-test-case-health-scenarios.use-case.spec.ts`
- added: `backend/src/test-execution/features/list-test-case-health-scenarios/list-test-case-health-scenarios.use-case.ts`
- deleted: `backend/src/test-execution/features/manage-dashboards/manage-dashboards.controller.ts`
- added: `backend/src/test-execution/features/reset-dashboard/reset-dashboard.controller.ts`
- added: `backend/src/test-execution/features/reset-dashboard/reset-dashboard.use-case.ts`
- added: `backend/src/test-execution/features/save-dashboard/save-dashboard.controller.ts`
- added: `backend/src/test-execution/features/save-dashboard/save-dashboard.use-case.ts`
- added: `backend/src/test-execution/features/select-dashboard/select-dashboard.controller.ts`
- added: `backend/src/test-execution/features/select-dashboard/select-dashboard.use-case.ts`
- modified: `backend/src/test-execution/public/execution-dashboard-backup.facade.ts`
- modified: `backend/test/automation-reporting.persistence.spec.ts`
- added: `backend/test/dashboard-controllers.spec.ts`

### Phase 6: closure documents

- modified: `backend/src/intelligence/README.md`
- modified: `backend/src/platform/README.md`
- modified: `backend/src/test-execution/README.md`
- modified: `backend/src/test-management/README.md`
- modified: `docs/architecture/backend-architecture-conventions.md`
- added: `docs/architecture/arch-08-progress.md` (this file)

### Files edited by more than one phase

| File | Phases and hunks |
| --- | --- |
| `backend/src/test-management/test-management.module.ts` | P1 folds the executors, bootstraps, `StorageModule`, `ProjectBackup` entity and the audit registration; P2 drops the `CatalogMaintenanceFacade` export; P3 replaces the backup service and controller with the six slices and `domain/backup/` providers |
| `backend/src/test-execution/test-execution.module.ts` | P1 adds the health and backup registrations; P2 drops `exports`; P4 swaps the review controller and service for the review slices; P5 swaps the dashboard controller and service for the dashboard slices; the `./dashboards/*` import paths are P5 |
| `backend/src/intelligence/intelligence.module.ts` | P1 adds the backup registration and the capabilities slice; P2 drops `exports` |
| `backend/src/platform/platform.module.ts` | P1 adds the root infrastructure and `HealthController`; P2 drops the `SchedulerModule` export |
| `backend/architecture/eslint-plugin.mjs`, `backend/architecture/boundaries.test.mjs` | P1 adds the root-file rule, the Platform technical-controller allowance and their tests; P2 replaces the legacy ownership lookups |
| `backend/test/catalog-backup.postgres.spec.ts` | P1 uses the new registration methods; P3 builds the archive, validation, coordinator and restore use case |
| `backend/test/dashboard-backup-integration.spec.ts` | P3 builds `ProjectBackupArchive`; P5 updates the dashboard import paths |
| `backend/test/execution-catalog.postgres.spec.ts`, `backend/test/identity-composition.spec.ts` | P1 only |
| `backend/architecture/README.md` | P2 rewrite; P6 adds the link to this record |
| `backend/architecture/legacy-ownership.mjs` | P1 only removes the `app.controller` names from the root-file list; P2 deletes the file (replaced by `source-ownership.mjs`). A P1-only PR keeps the file with that one edit |

Phase independence: P3, P4 and P5 touch disjoint slice and domain directories. They share only
the module files above (and P5 the exceptions inventory), so they can merge in any order after
P1 and P2.

## Validation

Commands run from the worktree root. `yarn` is 4.10.3, Node 24.22.0. PostgreSQL suites ran on a
disposable `pgvector/pgvector:0.8.2-pg18-trixie` container with trust authentication
(`MIGRATION_TEST_POSTGRES_PORT`, `DASHBOARD_TEST_POSTGRES`, `HEALTH_TEST_POSTGRES`,
`FILTER_PIE_TEST_POSTGRES`, `FAILURE_TRENDS_TEST_POSTGRES`, `MEASUREMENT_TEST_POSTGRES`,
`OVERVIEW_TEST_POSTGRES_PORT`, `MIGRATION_CATALOG_DATABASE_URL`, `MIGRATION_TEST_DATABASE_URL`,
`REVIEW_TEST_POSTGRES`, `TEST_RUN_CLEANUP_DATABASE_URL`, one database each, file parallelism
off). No migration ran against a developer database. The e2e stack ran through
`e2e/` and Testcontainers.

### Baseline on `b442e61e`, before any change

| Check | Result |
| --- | --- |
| `yarn install` | ok |
| `yarn workspace testsaurus-backend architecture:check` | pass (1021 files, 0 cycles) |
| `yarn workspace testsaurus-backend test:architecture` | pass, 30 of 30 |
| backend `typecheck` and `build` | pass, **after** `yarn workspace @testsaurus/shared build`. Without it both report 169 errors (`@testsaurus/shared` unresolved); this is the known shared-package friction, not a repository failure |
| backend `test` | exit 0; 119 files passed, 21 skipped; 1225 tests passed, 152 skipped |
| backend `test` with every PostgreSQL gate on | 136 files passed, 3 failed, 1 skipped; **1366 passed, 3 failed**, 8 skipped (failures below) |
| root `yarn typecheck` | **fails** in `mcp-server`: 6 x TS2589 (`src/tools/folders.ts`, `test-cases.ts` x3, `test-runs.ts` x2). Backend, frontend and shared pass. Needs `NODE_OPTIONS=--max-old-space-size=8192` or the frontend step runs out of memory |
| `validate-arch01-startup.cjs b442e61e b442e61e` | pass: 238 routes, 159 OpenAPI paths, restart, JWKS auth, storage, database |
| e2e `backup-restore`, `scheduled-backup`, `dashboard-review`, `review-anomaly` | 7 tests, 6 passed, **1 failed** (below) |

Failures that already exist on the base commit, not attributed to ARCH-08:

- `test/semantic-catalog.postgres.spec.ts` (whole suite): loads `dist/src/embedding/embedding.service`,
  a path removed by the ARCH-06 migration.
- `test/execution-catalog.postgres.spec.ts` (2 tests): load `dist/src/test-runs/test-run.entity` and
  `TestRunsService`, both removed. An ad hoc copy with the entity paths corrected passed the
  health-evidence test against PostgreSQL after the registry split (copy deleted, not part of the change).
- `test/dashboard-automation-selections.persistence.spec.ts` (1 test): `rejects ambiguous deltas`
  expects a rejected promise but the use case throws synchronously.
- e2e `backup-restore.spec.ts:83` J18 invalid ZIP: expects 400, the API returns 500 because
  `JSZip.loadAsync` throws a plain `Error`. ARCH-08 preserves this behavior.
- mcp-server typecheck (above).

### Per phase

Every phase ended with `architecture:check` (0 cycles), `test:architecture`, backend
`typecheck` and `build` green, and the two-revision comparison **PASS**: 238 identical routes,
identical OpenAPI hash (159 paths), identical Swagger UI and YAML bytes, migration history,
tables, scheduled jobs and registered task executors, plus restart. The comparison used a copy of
`validate-arch01-startup.cjs` that snapshots the uncommitted working tree instead of
`git archive <ref>` (nothing was committed); the repository script is unchanged. Re-run the real
script with the PR commits before merge.

| Phase | Gate results |
| --- | --- |
| 1 | `test:architecture` 34 of 34 (4 new cases: AppModule imports, root-file rules, retired root files, Platform controller placement). Unit suite initially failed `identity-composition.spec.ts` (it built the real database module once Platform owned it); fixed by overriding `DatabaseModule` with the fixture, and the spec now also asserts that both backup participants and both health readers are registered. Full PostgreSQL run: same 3 failed + 1 failed suite as baseline, 1370 passed. e2e `backup-restore`, `scheduled-backup`, `dashboard-review`, `review-anomaly`, `security-headers`, `artifact-auth`: 13 tests, 12 passed, J18 failed as at baseline |
| 2 | unit 121 files passed, 21 skipped; 1229 passed, 152 skipped; startup comparison pass (proves the trimmed `exports` still resolve every injection) |
| 3 | focused unit 21 files, 140 tests passed; PostgreSQL `catalog-backup.postgres.spec.ts` + `identity-directory.postgres.spec.ts`: 8 of 8 (round trip with ID remapping, rollback after a late participant failure with upload compensation, unscoped-write rejection); e2e `backup-restore` + `scheduled-backup`: 4 tests, 3 passed, J18 as at baseline |
| 4 | PostgreSQL review suite `test/review.persistence.spec.ts`: **28 of 28** (including concurrent promotion and audit rollback); e2e `dashboard-review` + `review-anomaly`: 3 of 3 |
| 5 | PostgreSQL named set (dashboards 8, failure trends 2, filter pie 7, test case health 1, review 28, catalog backup 3): 6 files, 49 of 49; e2e `dashboard-review` + `review-anomaly`: 3 of 3 |

### Final state

| Check | Result |
| --- | --- |
| `yarn workspace testsaurus-backend architecture:check` | exit 0: 1087 files, 0 cycles |
| `yarn workspace testsaurus-backend test:architecture` | exit 0: 34 of 34 |
| backend `typecheck` / `build` | exit 0 / exit 0 |
| backend `test` | exit 0: 137 files passed, 21 skipped; **1301 passed**, 152 skipped (baseline 1225 passed, 152 skipped) |
| backend `test` with every PostgreSQL gate on | 154 files passed, 3 failed, 1 skipped; **1442 passed**, 3 failed, 8 skipped. The 3 failures and the failed suite are exactly the baseline set (baseline 1366 passed) |
| root `yarn typecheck` (8 GB heap) | exit 2 from `mcp-server` alone: the identical 6 TS2589 errors as baseline. Backend, frontend and shared pass |
| frontend, shared and MCP builds | not run: `shared/`, `frontend/` and `mcp-server/` are unchanged, so no export changed |
| two-revision startup and route comparison, `b442e61e` vs working tree | PASS: 238 = 238 routes, OpenAPI hash equal, restart ok |
| e2e full suite (`cd e2e && yarn playwright test`, 52 tests incl. the smoke spec J01) | 51 passed, **1 failed**: the baseline J18 invalid-ZIP test (400 expected, 500 received) |
| `graphify update .` | skipped: no `graphify-out/` exists in this worktree |

Docker's VM has 3.8 GB: building the backend and frontend images concurrently (what
`yarn playwright test` does on a cold cache) ran out of memory. Building them one after the other
first (`docker compose -f compose.e2e.yml build backend`, then `frontend`) avoided it.

## Risks and follow-ups for the reviewer

- **Config load timing.** `ConfigModule.forRoot` is now evaluated when `platform.module.ts` is
  first imported, earlier than in `app.module.ts`. Nothing reads `process.env` at import time
  (only `main.ts`, after Nest starts and loads `.env`), and startup is identical, but
  anything added later that reads the environment at import time would see it differently.
- **Initialization order.** Moving the health, coverage and backup bootstraps and executors into
  `TestManagementModule` changes their `onModuleInit` order relative to Execution and
  Intelligence. Scheduler and task discovery are deeper in the module graph and still initialize
  first; the bootstraps are idempotent. Scheduled jobs and registered executors are identical.
- **Route registration order.** Backup routes are now registered with the Management controllers,
  before Execution and Intelligence. No route has a parameter in the second segment, so none can
  shadow another.
- **Dashboards persistence spec location.** It sits at the Execution context root so it can drive
  six slices (see above). Reviewers who prefer another home should move it with its four
  exceptions together.
- **Stale test and doc debt, unchanged.** The four pre-existing PostgreSQL failures, the J18
  invalid-ZIP 500, the `mcp-server` typecheck, and `docs/backend/**` plus the module listing in
  `AGENTS.md`, which still describe the pre-migration modules.
- **Public registry API change.** `ProjectBackupParticipants.register(a, b)` and
  `AutomationHealthEvidenceRegistry.register(a, b)` are replaced by one method per participant.
  The only callers were the former AppModule factories and three specs, all updated.
- **Approval.** The project owner approved the 66 TypeORM metadata and 6 fixture exceptions on
  2026-11-09, and accepted the config timing, initialization order and route order notes above.
  A central-registry replacement remains a candidate follow-up PR, only with a proven
  entity-metadata equivalence test; removing relations is a schema change and out of scope.

## Dev sync: #214 Trash and #234 merged into the hexagonal backend

`git merge origin/dev` (`db640e46`, fork point `a57314e2`) is committed as one merge commit. The 30
backend conflicts were resolved by porting dev's changes into the owning slices; every resurrected
flat-root file (`folders/`, `review/`, `project-backups/`, `test-cases/`, `test-runs/`) was deleted.
Frontend, `shared/` and docs merged as dev has them. The plan is
[arch-08-dev-sync-plan.md](arch-08-dev-sync-plan.md).

### Where each change landed

| Change | Owner and location |
| --- | --- |
| `TestCase.deletedAt` and trash columns, folder FK `SET NULL` | Management `domain/test-case.entity.ts` |
| Impact, trash, list, restore, purge, folder impact, embedded step source | Management slices `get-test-case-delete-impact`, `trash-test-cases`, `list-trashed-test-cases`, `restore-trashed-test-cases`, `purge-trashed-test-cases`, `get-folder-delete-impact`, `get-embedded-scenario-step-source`; shared logic in `domain/trash/` (`TestCaseTrasher`, `TestCaseTrashImpact`, `TestCasePurge`, `TrashSelection`) |
| Delete test case / folder now trash | `delete-test-case`, `delete-folder` call `TestCaseTrasher`; both take `?confirm=` |
| Purge job | `adapters/test-case-trash-purge.executor.ts` and `...-schedule-bootstrap.service.ts` |
| Trashed cases hidden from catalog reads | `deletedAt IS NULL` in search SQL, health sources, project case ids, review candidates and lock, coverage analysis, semantic candidates, duplicates, index targets, metadata keys, automation-health evidence SQL. Intelligence is covered through these Management contracts; no Intelligence file needed new SQL |
| `test_case_trash_removals` entity | Execution `domain/test-case-trash-removal.entity.ts` |
| Future-scope removal, scope review | Execution `domain/trash-scope.ts`, slices `list-pending-trash-scope`, `resolve-trash-scope`, `ExecutionTrashParticipant` |
| Management/Execution seam | `test-management/public/test-case-trash-participants.ts` (`TestCaseTrashParticipants`), registered from `TestExecutionModule`; runs inside Platform's `DatabaseTransactionScope` |
| Run settings `scopeRemovals` and `emptyJobs` | Execution `ExecutionPlanning.getAutomationConfiguration` |
| Emptied jobs skipped, `TEST_CASES_UNAVAILABLE`, purged-source items | `github-dispatch-planner.ts`, `execution-starter.ts`, `manual-execution-state.ts`, backup restore in `execution-project-backup.facade.ts` |
| #234 run list summaries | `list-test-runs-by-project` |
| Trashed sources still readable by run screens and ingest | `get-live-catalog-cases` (`withDeleted`, projection gained the four trash fields so it matches the entity JSON), `embeddedDefinitions(projectId, { includeTrashed })` |
| Audit actions `trashed`, `restored`, `purged` | `identity/public/audit-record.ts`, written through `IdentityAuditFacade` as dev did (after commit) |
| Migrations | `platform/database/migrations/`, names unchanged, registered last in `DATABASE_MIGRATIONS` |
| Frozen fixture | `test/fixtures/legacy-automation-health-query.ts` reverted to ours; the live query change is in `automation-health-evidence.adapter.ts` |

Migration name clash (decision 1): `1793600000000-AddTestCaseTrash` and
`1793600000000-RepairCucumberMigrationSkips` share a timestamp on different tables. Both are
registered; the registry array order is Repair (earlier in the list) and Trash last. The Trash spec
reverts and re-applies both Trash migrations successfully.

Architecture exceptions: 72 to 73. The only addition is the registry import of
`test-execution/domain/test-case-trash-removal.entity` in `database.config.ts`.

### Deviations from the plan

- `TestCaseTrashParticipants` has a fourth method, `restoreCases(scope, caseIds)`. Restore must return
  `pendingScope` and reset `sourceDeletedAt`, which are Execution data. The history stamp that dev wrote
  from the trash transaction is folded into `removeFromFutureScope`; `purgeCases` stamps before delete.
- Execution reads trashed/live case facts through a new Management read, `ExecutionCatalogFacade.caseStates`
  (slice `get-execution-case-states`), rather than querying `test_cases`.
- Hand-built `test_cases` tables in four PostgreSQL fixtures gained a `deletedAt` column.
- `vitest.postgres.config.mts` also includes `test/test-case-trash.postgres.spec.ts`. Dev's spec was moved to
  `backend/test/` because it drives both contexts.
- `e2e` was not changed.

### Route differences against `b442e61e` (238 routes)

Candidate 247 routes: 9 added, 0 removed. Added: `GET|POST projects/:projectId/test-cases/trash`,
`POST .../test-cases/delete-impact`, `POST .../trash/restore`, `.../trash/pending-scope`,
`.../trash/resolve-scope`, `.../trash/purge`, `GET projects/:projectId/embedded-scenarios/step-source`,
`GET projects/:projectId/folders/:id/delete-impact`. OpenAPI paths 159 to 167. Migrations added: the two
Trash ones. Table added: `test_case_trash_removals`. Scheduled job and task executor added:
`test-case-trash-purge`. The repository script asserts exact route equality, so it was run as a copy
that dumps both results instead (`startup-compare.cjs` in the session scratchpad); the repository script
is unchanged. Restart, JWKS auth, storage and database checks passed on both revisions. Method, auth,
DTO and operationId metadata were copied from dev; OpenAPI parity with dev's own document was not diffed.

### Validation

| Gate | Result |
| --- | --- |
| `architecture:check` | pass, 1122 files, 0 cycles |
| `test:architecture` | 34 of 34 |
| shared build, backend `typecheck`, `build` | pass |
| backend unit suite | 138 files passed, 21 skipped; 1315 passed, 152 skipped |
| Trash PostgreSQL spec (ported, 15 tests) | 15 of 15, including migration revert and re-apply |
| All PostgreSQL gates on (backup, review, dashboards, catalog, measurement, health, pie, trends, overview, migrations) | 155 files passed; 4 failed tests in 3 files, all pre-existing: `semantic-catalog` (stale `dist/src/embedding`), `execution-catalog` x2 (stale `dist/src/test-runs`), `dashboard-automation-selections` ambiguous deltas. Review suite 28 of 28 |
| Frontend typecheck and tests | pass; 195 files, 1913 passed, 7 skipped |
| Startup and route comparison | above |
| e2e full suite (images built one at a time) | 49 of 52 passed. J18 invalid ZIP 500 is pre-existing. J20 failed on drag timing and passed on rerun (2 of 2). J01 fails: its delete step waits for `DELETE /test-cases/:id` after confirm, but dev's UI now asks for a typed refId because the case is in a run. This is a stale spec against dev's new dialog, not a backend change; not fixed here |
| `mcp-server` typecheck, graphify update | not run |
