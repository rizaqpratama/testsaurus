# Bamboo Integration Retirement Plan

> **Status:** Repository implementation complete; production cutoff and migration rehearsal remain pending.
>
> **Target:** September 2026. Exact cutoff date and maintenance window are TBD.
>
> **Tracking:** Repository work was implemented on August 24, 2026. Unchecked items require deployment access, a live database, Docker, or external Bamboo-owner coordination.

## Goal

Remove all active Bamboo integration capabilities from Testsaurus after the organization stops using Bamboo, while preserving completed QA results and keeping GitHub automation fully functional.

This includes Bamboo configuration, credentials, suite mappings, build queue/rerun behavior, result ingestion, build metadata, UI, shared contracts, the Bamboo-backed Expedio Runner, environment variables, tests, generated OpenAPI output, and active documentation.

## Recommended End State

- GitHub is the only supported automated test-run provider.
- Users cannot configure or store Bamboo tokens.
- Test suites cannot configure Bamboo plans or Bamboo URLs.
- Testsaurus cannot queue, rerun, inspect, or ingest Bamboo builds.
- Expedio Runner is removed from navigation and its routes no longer exist.
- Historical test-run results, snapshots, item statuses, notes, artifacts, and audit records remain available.
- Bamboo credentials, plan mappings, build metadata, and external build URLs are removed from the database.
- Historical Bamboo executions are represented generically as `legacy` executions, without Bamboo-specific application code.
- Old migration files remain intact so an empty database can replay the complete migration history before applying the retirement migration.

## Scope Boundaries

### In scope

- Bamboo personal access token storage and encryption integration ID.
- Bamboo plan mappings attached to test suites.
- Bamboo automated test-run creation.
- Bamboo build queue, new-build, and rerun APIs.
- Bamboo JSON, JUnit XML, and QA artifact ingestion endpoints.
- Bamboo build metadata on executions.
- Bamboo labels, links, badges, dialogs, and settings UI.
- Expedio/QAX frontend functionality used to browse Bamboo plans and builds.
- Bamboo environment variables and active documentation.
- Bamboo-specific and Expedio-specific tests.

### Out of scope unless separately approved

- GitHub workflow integration and GitHub result ingestion.
- Manual test runs.
- Jira, Confluence, Cucumber, and GitHub credentials.
- Bitbucket integration fields. Bitbucket appears beside Bamboo in the legacy test-suite form but is a separate integration and must not be removed implicitly.
- Deleting historical test results or test-run artifacts.
- Rewriting already-applied migration files.
- Removing Bamboo references from immutable audit records or dated historical design/plan documents.

## Decisions Required Before Implementation

- [ ] Confirm the final Bamboo cutoff date and maintenance window.
- [x] Confirm that the Expedio Runner has no non-Bamboo use case and can be removed completely.
- [x] Confirm that `NEXT_PUBLIC_QAX_API_URL` is not used outside the Expedio Runner.
- [x] Confirm that Bitbucket remains supported.
- [x] Approve deletion of Bamboo credentials, suite-plan mappings, build numbers, result keys, and build URLs.
- [x] Approve converting historical execution trigger value `bamboo` to the generic value `legacy`.
- [ ] Decide whether Bamboo build metadata must be exported before it is dropped.
- [x] Decide whether historical audit-log strings containing `bamboo` must be retained for compliance. Retained unchanged.
- [ ] Confirm whether any external Bamboo jobs will still send callbacks after cutoff. All jobs must be stopped before the ingest endpoint is removed.
- [x] Confirm whether a temporary `410 Gone` response is required for retired Bamboo endpoints. Routes were removed directly and return `404`.

## Data Retention Policy

### Preserve

- `test_runs` records.
- `test_run_executions` records, after normalizing `trigger` from `bamboo` to `legacy`.
- Test-run items and their execution statuses.
- Test-run snapshots.
- Uploaded test-run artifacts and object-storage files.
- Test-run ingest/idempotency records that are not Bamboo-specific at the schema level.
- Audit-log records, even when their historical action or metadata mentions Bamboo.

### Remove

- Encrypted `users.bambooToken` values.
- Rows in `test_suite_bamboo_plans`.
- Rows in `test_run_bamboo_builds`.
- `test_runs.testSuiteBambooPlanId` references.
- Legacy `test_suites.bambooPlanUrl` and `test_suites.bambooBuildUrl` values.
- `scopeFilter.integrationProvider = "bamboo"` markers.

### Information lost by the removal migration

Unless exported first, the following will no longer be available:

- Bamboo plan names and keys.
- Bamboo build numbers and result keys.
- Bamboo build URLs and queued timestamps.
- The user who triggered a Bamboo build through Testsaurus.
- Stored Bamboo PATs.

Actual Testsaurus test results are stored separately and must not be deleted.

## File and Component Inventory

### Backend: test-run Bamboo execution and ingestion

| File | Action | Required change |
|---|---|---|
| `backend/src/test-runs/test-runs.controller.ts` | Modify | Remove Bamboo run-new, rerun, and ingest routes and imports. |
| `backend/src/test-runs/test-runs.service.ts` | Modify | Remove credentials, HTTP queue calls, build metadata, Bamboo parsing/ingestion, routing, joins, validation, and audit actions. Preserve GitHub/manual logic. |
| `backend/src/test-runs/test-runs.module.ts` | Modify | Unregister Bamboo entities. |
| `backend/src/test-runs/test-run.entity.ts` | Modify | Remove Bamboo plan/build fields and relations. |
| `backend/src/test-runs/test-run-execution.entity.ts` | Modify | Remove the Bamboo build relation; support a generic `legacy` trigger if approved. |
| `backend/src/test-runs/test-run-bamboo-build.entity.ts` | Delete | Bamboo build persistence model is retired. |
| `backend/src/test-runs/dto/ingest-bamboo-results.dto.ts` | Delete | Bamboo ingest contract is retired. |
| `backend/src/test-runs/dto/create-test-run.dto.ts` | Modify | Remove `testSuiteBambooPlanId`. |
| `backend/src/test-runs/dto/update-test-run.dto.ts` | Modify | Remove `testSuiteBambooPlanId`. |
| `backend/src/test-runs/test-runs.service.spec.ts` | Modify | Delete Bamboo suites and add regression coverage for GitHub/manual/history behavior. |
| `backend/src/common/guards/project-scope.guard.spec.ts` | Modify | Remove Bamboo ingest-route fixture/expectation. |

#### Backend routes to remove

- `POST /api/v1/test-runs/:id/bamboo/run-new`
- `POST /api/v1/test-runs/:id/bamboo/rerun`
- `POST /api/v1/runs/ingest/bamboo`

#### Service behavior to remove from `TestRunsService`

- `BambooQueueResult` and related helper types.
- `resolveBambooCredentials`.
- Bamboo REST queue calls and `bamboo.variable.*` query parameters.
- `upsertBambooBuild`.
- `parseBambooJunitXml` if it has no non-Bamboo caller after removal.
- Bamboo-specific execution lookup by build result key/build number.
- Bamboo JSON/JUnit/ZIP/QA artifact finalization methods.
- `runNewBambooBuild` and `rerunBambooBuild`.
- Bamboo plan/build repository injection.
- Relations and response decoration for `testSuiteBambooPlan` and `bambooBuild`.
- Create/update checks that allow or validate `testSuiteBambooPlanId`.
- Bamboo audit actions such as `bamboo_run_new` and `bamboo_rerun`.
- Comments and error messages that describe GitHub/Bamboo jointly.

Carefully retain shared ingestion helpers that are still used by GitHub. Delete a parser/helper only after checking its call sites.

### Backend: test-suite Bamboo configuration

| File | Action | Required change |
|---|---|---|
| `backend/src/test-suites/test-suites.controller.ts` | Modify | Remove all Bamboo plan CRUD endpoints. |
| `backend/src/test-suites/test-suites.service.ts` | Modify | Remove Bamboo repository injection and CRUD/default-plan logic. |
| `backend/src/test-suites/test-suites.module.ts` | Modify | Unregister `TestSuiteBambooPlan`. |
| `backend/src/test-suites/test-suite.entity.ts` | Modify | Remove `bambooPlans`, `bambooPlanUrl`, and `bambooBuildUrl`. Keep `bitbucketUrl`. |
| `backend/src/test-suites/test-suite-bamboo-plan.entity.ts` | Delete | Bamboo plan persistence model is retired. |
| `backend/src/test-suites/dto/upsert-test-suite-bamboo-plan.dto.ts` | Delete | Bamboo plan API contract is retired. |
| `backend/src/test-suites/dto/create-test-suite.dto.ts` | Modify | Remove `bambooPlanUrl` and `bambooBuildUrl`. Keep unrelated fields. |

#### Backend routes to remove

- `GET /api/v1/projects/:projectId/test-suites/:id/bamboo-plans`
- `POST /api/v1/projects/:projectId/test-suites/:id/bamboo-plans`
- `PATCH /api/v1/projects/:projectId/test-suites/:id/bamboo-plans/:planId`
- `DELETE /api/v1/projects/:projectId/test-suites/:id/bamboo-plans/:planId`

### Backend: user Bamboo credentials

| File | Action | Required change |
|---|---|---|
| `backend/src/users/users.controller.ts` | Modify | Remove the Bamboo settings endpoint and DTO import. |
| `backend/src/users/users.service.ts` | Modify | Remove Bamboo token scanning, selection, status, encryption, loading, and credential resolution. |
| `backend/src/users/user.entity.ts` | Modify | Remove `bambooToken`. |
| `backend/src/users/dto/update-bamboo-settings.dto.ts` | Delete | Bamboo token contract is retired. |
| `backend/src/users/users.service.spec.ts` | Modify | Remove Bamboo token and resolver tests; retain coverage for other credentials. |
| `backend/src/common/crypto/integration-credentials-crypto.service.ts` | Modify | Remove `bamboo` from `IntegrationId`. |
| `backend/src/common/crypto/integration-credentials-crypto.service.spec.ts` | Modify | Remove Bamboo key-derivation cases; retain other integration coverage. |

#### Backend route to remove

- `PATCH /api/v1/users/me/bamboo-settings`

`GET /api/v1/users/me` must stop returning `hasBambooToken`.

### Backend: database registration and migration

| File | Action | Required change |
|---|---|---|
| `backend/src/database/database.config.ts` | Modify | Unregister deleted Bamboo entities and register the new retirement migration. Keep old migration imports/registration. |
| `backend/src/database/migrations/<timestamp>-RemoveBambooIntegration.ts` | Create | Normalize historical data, drop Bamboo constraints/tables/columns, and provide a documented rollback policy. |

Do not edit or delete these historical migrations:

- `1749200000000-AddBambooAndBitbucketUrlsToTestSuites.ts`
- `1750300000000-AddSuiteWorkflowsAndBambooPlans.ts`
- `1750600000000-AddTestRunBambooBuilds.ts`
- `1760000000000-AddBambooTokenToUsers.ts`
- `1760100000000-DropBambooSuiteUrls.ts`
- The Bamboo-related sections of `1760900000007-AddTestRunExecutions.ts`

An empty database must be able to run the historical migrations followed by the removal migration.

### Shared package

| File | Action | Required change |
|---|---|---|
| `shared/src/index.ts` | Modify | Remove Bamboo interfaces and fields; add `legacy` trigger if approved. |
| `shared/src/index.d.ts` | Regenerate/update | Keep the published declaration contract synchronized. |

Remove:

- `TestSuiteBambooPlan`.
- `TestRunBambooBuild`.
- `TestSuite.bambooPlanUrl` and `TestSuite.bambooBuildUrl`.
- `TestRun.testSuiteBambooPlanId`.
- `TestRun.testSuiteBambooPlan`.
- `TestRun.bambooBuild`.
- `TestRunExecution.bambooBuild`.
- `'bamboo'` from `TestRunExecutionTrigger`.

Recommended replacement trigger union:

```ts
export type TestRunExecutionTrigger = 'manual' | 'github' | 'legacy';
```

### Frontend: automated test-run flow

| File | Action | Required change |
|---|---|---|
| `frontend/src/components/test-runs/TestRunForm.tsx` | Modify | Remove provider selector, Bamboo plan state/loading/validation/fields, and Bamboo payload values. GitHub becomes the only automated provider. |
| `frontend/src/components/test-runs/TestRunForm.test.tsx` | Modify | Delete Bamboo cases and assert GitHub-only automated creation. |
| `frontend/src/components/test-runs/TestRunDetail.tsx` | Modify | Remove Bamboo handlers, state, dialogs, labels, links, and build metadata. |
| `frontend/src/components/test-runs/TestRunDetail.test.tsx` | Modify | Remove Bamboo action/detail cases; add legacy-history and GitHub regression cases. |
| `frontend/src/components/test-runs/TestRunModeSections.tsx` | Modify | Remove Bamboo props and conditional UI; simplify GitHub actions. |
| `frontend/src/components/test-runs/test-run-mode.ts` | Modify | Remove Bamboo provider detection and stop assuming every automated run is GitHub. |
| `frontend/src/components/test-runs/test-run-mode.test.ts` | Modify | Cover GitHub, manual, and legacy/unmapped historical runs. |
| `frontend/src/components/test-runs/ExecutionHistoryPanel.tsx` | Modify | Remove Bamboo labels/build numbers; render `legacy` generically. |
| `frontend/src/components/test-runs/ExecutionHistoryPanel.test.tsx` | Modify | Replace Bamboo cases with legacy-history cases. |
| `frontend/src/components/test-runs/TestRunList.tsx` | Modify | Remove Bamboo provider detection and badges. |
| `frontend/src/components/test-runs/TestRunList.test.tsx` | Modify | Remove Bamboo fixtures and preserve GitHub/manual coverage. |
| `frontend/src/app/projects/[projectId]/test-runs/[runId]/test-cases/[testCaseId]/page.tsx` | Modify | Stop copying `bambooBuild` from execution details. |

Important behavior: `getTestRunIntegrationProvider` must return GitHub only when a GitHub workflow/provider is actually present. It must not classify every historical automated run as GitHub after Bamboo fields are removed.

### Frontend: suite and integration settings

| File | Action | Required change |
|---|---|---|
| `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx` | Modify | Remove Bamboo plan state, parallel loads, CRUD handlers, section, copy, and delete-dialog branch. Keep GitHub workflows. |
| `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx` | Modify | Remove Bamboo mocks/cases and retain GitHub workflow coverage. |
| `frontend/src/components/settings/BambooSettingsForm.tsx` | Delete | Bamboo PAT UI is retired. |
| `frontend/src/components/settings/BambooSettingsForm.test.tsx` | Delete | Component is retired. |
| `frontend/src/app/settings/integrations/page.tsx` | Modify | Remove Bamboo form import/rendering. |
| `frontend/src/components/test-suites/TestSuiteForm.tsx` | Modify | Remove legacy Bamboo plan/build URL state, inputs, and request values. Keep Bitbucket. |
| `frontend/src/components/test-suites/TestSuiteForm.test.tsx` | Modify | Remove Bamboo field/payload assertions. |

### Frontend: API clients

| File | Action | Required change |
|---|---|---|
| `frontend/src/lib/api/test-runs.ts` | Modify | Remove Bamboo plan ID and build run/rerun methods. |
| `frontend/src/lib/api/test-runs.test.ts` | Modify | Remove Bamboo client tests. |
| `frontend/src/lib/api/test-suite-plans.ts` | Modify | Remove Bamboo CRUD methods and type import. GitHub workflow APIs remain. |
| `frontend/src/lib/api/test-suite-plans.test.ts` | Modify | Remove Bamboo client tests. |
| `frontend/src/lib/api/users.ts` | Modify | Remove `hasBambooToken` and `updateBambooSettings`. |
| `frontend/src/lib/api/users.test.ts` | Modify | Remove Bamboo settings tests. |
| `frontend/src/lib/api/test-suites.ts` | Modify | Remove Bamboo URL request properties. |
| `frontend/src/lib/api/schedules.test.ts` | Modify | Replace the stale `bamboo-sync` fixture with a neutral registered job type. |

The `bamboo-sync` value currently appears only as a schedule API test fixture; no Bamboo scheduler executor was found. Before deployment, query production schedules for stale rows using that job type.

### Frontend: remove Expedio Runner

Delete the full route tree:

- `frontend/src/app/projects/[projectId]/expedio-runner/page.tsx`
- `frontend/src/app/projects/[projectId]/expedio-runner/[plan_key]/page.tsx`
- `frontend/src/app/projects/[projectId]/expedio-runner/[plan_key]/[phase]/[queue]/page.tsx`
- `frontend/src/app/projects/[projectId]/expedio-runner/[plan_key]/[phase]/[queue]/[job_key]/page.tsx`

Delete the entire `frontend/src/components/expedio-runner/` directory, including implementation and tests:

- `DonutChart.tsx` and `DonutChart.test.tsx`
- `ExpedioRunnerSidebar.tsx` and `ExpedioRunnerSidebar.test.tsx`
- `JobDetails.tsx` and `JobDetails.test.tsx`
- `JobTabs.tsx` and `JobTabs.test.tsx`
- `PlanDetailsTable.tsx` and `PlanDetailsTable.test.tsx`
- `ProjectCard.tsx` and `ProjectCard.test.tsx`
- `TestCaseDetails.tsx` and `TestCaseDetails.test.tsx`

Delete supporting hooks and API code:

- `frontend/src/hooks/useExpedioJobStatus.ts`
- `frontend/src/hooks/useExpedioJobStatus.test.ts`
- `frontend/src/hooks/useFetchTestCases.ts`
- `frontend/src/hooks/useFetchTestCases.test.ts`
- `frontend/src/lib/api/expedio-runner.ts`
- `frontend/src/lib/api/expedio-runner.test.ts`

Modify `frontend/src/components/layout/Sidebar.tsx`:

- Remove `IconExpedio`.
- Remove `isExpedioRunner` route detection.
- Remove the Expedio Runner navigation item.
- Remove `Rocket` import if unused afterward.

Remove deployment configuration for:

- `NEXT_PUBLIC_EXPEDIO_API_URL`.
- `NEXT_PUBLIC_QAX_API_URL`, after confirming it has no other consumer.

Also remove now-unused network access, secrets, allowlists, or monitoring associated with the Expedio/QAX endpoints from deployment infrastructure outside this repository.

### Configuration and generated API contract

| File | Action | Required change |
|---|---|---|
| `.env.example` | Modify | Remove `BAMBOO_BASE_URL`. |
| `backend/.env.example` | Modify | Remove `BAMBOO_BASE_URL`. |
| `backend/openapi.yaml` | Regenerate | Remove Bamboo paths, schemas, DTO fields, and response properties. Do not hand-edit if the normal generator can produce it. |

No Bamboo-specific npm package was found, so dependency removal is not currently expected.

### Active documentation

Update current documentation:

- `AGENTS.md`
- `README.md`
- `docs/intro.md`
- `docs/auth-and-rbac.md`
- `docs/backend/overview.md`
- `docs/backend/modules/test-runs.md`
- `docs/backend/modules/test-suites.md`
- `docs/backend/modules/users.md`
- `docs/ci/github-workflow.md` if wording still describes Bamboo/GitHub fallbacks jointly.

Historical documents under `docs/superpowers/plans/` and `docs/superpowers/specs/` should normally remain unchanged. If discoverability is a concern, add a short retirement banner linking to this plan instead of rewriting their historical contents.

## Database Migration Design

### Pre-migration audit

Run read-only counts and record them in the deployment ticket:

```sql
SELECT count(*) AS users_with_bamboo_tokens
FROM users
WHERE "bambooToken" IS NOT NULL;

SELECT count(*) AS bamboo_plan_mappings
FROM test_suite_bamboo_plans;

SELECT count(*) AS bamboo_build_records
FROM test_run_bamboo_builds;

SELECT count(*) AS bamboo_executions
FROM test_run_executions
WHERE trigger = 'bamboo';

SELECT count(*) AS bamboo_scoped_runs
FROM test_runs
WHERE "scopeFilter" ->> 'integrationProvider' = 'bamboo';

SELECT count(*) AS stale_bamboo_schedules
FROM schedules
WHERE "jobType" = 'bamboo-sync';
```

Verify actual table/column casing against the live schema before running any statement.

### Optional export

Before dropping tables, export these fields if audit or troubleshooting retention is required:

```sql
SELECT * FROM test_suite_bamboo_plans ORDER BY id;
SELECT * FROM test_run_bamboo_builds ORDER BY id;
```

Store exports in the approved secure archive. Never export decrypted PATs. Encrypted `bambooToken` values are not useful without the master key and should normally be destroyed rather than archived.

### Migration `up` ordering

The exact constraint names must be confirmed from the migration history/live database. The retirement migration should perform operations in dependency order:

1. Convert execution triggers:

   ```sql
   UPDATE test_run_executions
   SET trigger = 'legacy'
   WHERE trigger = 'bamboo';
   ```

2. Remove Bamboo provider markers from JSONB scope filters while preserving all other filter keys:

   ```sql
   UPDATE test_runs
   SET "scopeFilter" = "scopeFilter" - 'integrationProvider'
   WHERE "scopeFilter" ->> 'integrationProvider' = 'bamboo';
   ```

3. Remove or disable any `schedules.jobType = 'bamboo-sync'` rows after confirming the scheduler schema and retention policy.
4. Drop the foreign key from `test_runs.testSuiteBambooPlanId` to `test_suite_bamboo_plans`.
5. Drop `test_runs.testSuiteBambooPlanId`.
6. Drop foreign keys from `test_run_bamboo_builds` to runs/executions.
7. Drop `test_run_bamboo_builds`.
8. Drop the foreign key from `test_suite_bamboo_plans` to test suites.
9. Drop `test_suite_bamboo_plans`.
10. Drop `users.bambooToken`.
11. Drop `test_suites.bambooPlanUrl` and `test_suites.bambooBuildUrl`.

Use `IF EXISTS` where consistent with existing migrations, but do not use it to hide unexpected schema drift. Validate the expected objects before deployment.

### Migration `down` policy

Recreating empty columns/tables does not restore deleted mappings, build metadata, or tokens. Therefore rollback is data-lossy unless a database backup is restored.

The migration should either:

- provide a structural `down` that recreates empty schema and clearly document the data loss; or
- throw/document that rollback requires restoring the pre-deployment database backup.

Recommended: provide structural `down` for development convenience, but treat production rollback as backup restoration.

### Deployment compatibility warning

The old backend references Bamboo columns during startup and normal requests. Once the schema is dropped, an old backend instance must not serve traffic or restart against the new database.

Use a coordinated deployment:

1. Stop Bamboo callbacks and queueing externally.
2. Drain/stop old backend instances.
3. Back up the database.
4. Run the new migration.
5. Start only the Bamboo-free backend version.
6. Deploy the matching frontend/shared build.

A rolling deployment mixing old and new backend versions is unsafe unless removal is split into a compatibility release and a later schema-drop release.

## Implementation Tasks

### Task 1: Freeze and audit Bamboo use

- [ ] Announce the cutoff and stop creation of new Bamboo-backed runs.
- [ ] Inventory external Bamboo jobs calling `/runs/ingest/bamboo`.
- [ ] Inventory users with PATs, suite mappings, build records, executions, and stale schedules.
- [ ] Confirm no Bamboo build is queued/running and no callback is pending.
- [ ] Export build/plan metadata if approved.
- [ ] Take and verify a restorable database backup.

### Task 2: Remove backend user credentials

- [x] Remove Bamboo settings DTO/controller/service/entity behavior.
- [x] Remove `hasBambooToken` from the current-user response.
- [x] Remove `bamboo` from credential crypto identifiers and boot scans.
- [x] Update backend user/crypto tests.

### Task 3: Remove backend suite mappings

- [x] Delete Bamboo plan entity and DTO.
- [x] Remove plan routes and service methods.
- [x] Remove entity/module/repository registration.
- [x] Remove suite-level Bamboo URL contract fields.
- [x] Preserve GitHub workflow and Bitbucket behavior.

### Task 4: Remove backend run/build/ingest behavior

- [x] Delete Bamboo build entity and ingest DTO.
- [x] Remove Bamboo controller routes.
- [x] Remove Bamboo service methods, repositories, joins, and validation.
- [x] Preserve generic helpers still needed by GitHub ingestion.
- [x] Ensure historical unmapped automated runs cannot trigger GitHub accidentally.
- [x] Update backend tests.

### Task 5: Add and verify the retirement migration

- [x] Create the new forward migration.
- [x] Normalize historical triggers to `legacy`.
- [x] Clean Bamboo provider markers from JSONB.
- [x] Drop Bamboo constraints, tables, and columns in dependency order.
- [x] Register the new migration and unregister deleted entities.
- [ ] Test migrating a populated pre-removal database.
- [ ] Test a completely fresh database running the entire migration chain.
- [x] Document the lossy rollback behavior.

### Task 6: Update shared contracts

- [x] Remove Bamboo types and fields from `shared/src/index.ts`.
- [x] Add generic `legacy` execution trigger if approved.
- [x] Regenerate `shared/src/index.d.ts` through the normal shared build.
- [x] Verify backend and frontend consume the same contract.

### Task 7: Remove Bamboo frontend settings and test-run UI

- [x] Remove Bamboo PAT settings.
- [x] Remove Bamboo plan management from project settings.
- [x] Remove Bamboo fields from the suite form.
- [x] Make GitHub the only automated test-run integration.
- [x] Remove Bamboo build actions, dialogs, metadata, history labels, and badges.
- [x] Add generic display behavior for preserved legacy executions.
- [x] Update relevant component and API-client tests.
- [x] Read and follow root `DESIGN.md` before changing frontend UI.

### Task 8: Remove Expedio Runner

- [x] Delete Expedio routes, components, tests, API module, and hooks.
- [x] Remove the sidebar entry and unused icon/imports.
- [x] Remove Expedio/QAX frontend environment configuration.
- [ ] Remove external infrastructure access/secrets/monitoring after confirmation.

### Task 9: Regenerate contracts and update documentation

- [x] Regenerate `backend/openapi.yaml`.
- [x] Remove `BAMBOO_BASE_URL` from example environments and deployment configuration.
- [x] Update active architecture, auth, module, README, and agent documentation.
- [ ] Mark historical Bamboo plans/specs as retired only if desired; do not rewrite history.

### Task 10: Residual-reference audit and verification

- [x] Search for Bamboo and Expedio references.
- [x] Review every remaining match and classify it as approved historical data/documentation or a defect.
- [x] Run focused tests during each task.
- [x] Run full backend, frontend, shared, and root verification.
- [ ] Exercise the GitHub automated-run flow end to end.
- [x] Verify retired endpoints are absent from the generated OpenAPI contract and use the chosen direct-removal behavior (`404`).

## Test Plan

### Backend regression coverage

- GitHub automated runs can still be created with workflow, branch, and commit.
- GitHub dispatch and rerun still create/update executions correctly.
- GitHub JSON, JUnit, and QA artifact ingestion still works.
- Manual test runs and new executions still work.
- Historical `legacy` executions can be read without Bamboo entities.
- Legacy executions cannot trigger GitHub builds accidentally.
- User credential encryption still works for Jira, Confluence, Cucumber, and GitHub.
- Test-suite GitHub workflow CRUD remains functional.
- Removed Bamboo endpoints are unreachable.
- Migration preserves test runs, execution items, snapshots, artifacts, and audit logs.

### Frontend regression coverage

- Automated run form shows GitHub workflow, branch, and commit without a provider selector.
- Automated run submission contains no Bamboo fields.
- GitHub run detail actions and execution history work.
- Legacy execution history renders without Bamboo-specific labels or crashes.
- Project Plans & Workflows settings manage GitHub workflows only.
- Settings Integrations contains no Bamboo PAT form.
- Test-suite form contains no Bamboo URL fields and still handles Bitbucket correctly.
- Sidebar and direct routing contain no Expedio Runner.

### Migration verification

- Upgrade a database containing Bamboo mappings/builds/tokens.
- Confirm row counts for core test results are unchanged before and after migration.
- Confirm all Bamboo tables/columns are gone.
- Confirm `trigger = 'bamboo'` count becomes zero and corresponding rows become `legacy`.
- Confirm non-Bamboo JSON scope-filter keys are preserved.
- Confirm a fresh database can run every migration successfully.

## Verification Commands

Run focused tests as files are changed, then run:

```bash
npm run build --workspace=shared
npm run test:backend
npm run test:frontend
npm run typecheck
npm run build
```

If Docker is available, run the release-gate harness from `e2e/` after adding or enabling relevant browser coverage:

```bash
cd e2e
npm test
```

Residual-reference audit:

```bash
rg -n -i --hidden \
  --glob '!node_modules' \
  --glob '!.git' \
  --glob '!**/.turbo/**' \
  --glob '!**/dist/**' \
  'bamboo|expedio|NEXT_PUBLIC_QAX_API_URL|NEXT_PUBLIC_EXPEDIO_API_URL' .
```

Expected remaining matches should be limited to:

- Historical migrations required for fresh database replay.
- Dated historical plans/specifications.
- This retirement plan.
- Historical audit/data exports outside runtime source, if retained.

## Rollout Plan

### Before cutoff

- [ ] Notify Bamboo job owners and API consumers.
- [ ] Stop creating new Bamboo-backed test runs.
- [ ] Reconfigure required automation in GitHub.
- [ ] Confirm GitHub workflows cover every suite that still needs automation.
- [ ] Record and test the database backup/restore procedure.
- [ ] Prepare dashboards/alerts for GitHub dispatch and ingestion failures.

### Cutoff window

- [ ] Disable Bamboo jobs and callbacks.
- [ ] Revoke or disable Bamboo integration access externally.
- [ ] Drain old backend instances.
- [ ] Back up the database and complete the pre-migration counts.
- [ ] Deploy migration, backend, frontend, and shared contract together.
- [ ] Run smoke checks for login, suites, manual runs, GitHub run creation, dispatch, ingestion, and history.

### After deployment

- [ ] Verify no requests target retired Bamboo endpoints.
- [ ] Verify no frontend errors reference removed fields/routes.
- [ ] Remove Bamboo/Expedio/QAX variables and secrets from deployment systems.
- [ ] Remove network allowlists and monitoring that exist solely for Bamboo/Expedio.
- [ ] Monitor GitHub automated runs through at least one full execution cycle.
- [ ] Retain the pre-removal backup and any approved metadata export for the agreed retention period.

## Rollback Plan

- Application rollback alone is unsafe after Bamboo columns/tables are dropped.
- Production rollback requires restoring the pre-removal database backup and redeploying the previous matching backend/frontend versions.
- If a temporary `410 Gone` compatibility release is used, it can be rolled back before the destructive schema migration.
- Never restore old Bamboo tokens after they have been intentionally revoked without security approval.

## Acceptance Criteria

- [ ] No UI offers Bamboo configuration, plan selection, build actions, links, or status labels.
- [ ] No Expedio Runner route or navigation remains.
- [ ] No active backend route can configure, queue, rerun, or ingest Bamboo.
- [ ] No runtime source imports a Bamboo entity, DTO, type, API, or credential identifier.
- [ ] `BAMBOO_BASE_URL`, Expedio, and Bamboo-only QAX configuration are removed from active deployment configuration.
- [ ] Bamboo tables and columns are removed by a forward migration.
- [ ] Historical QA results remain readable.
- [ ] Historical Bamboo executions are safe, generic legacy records and cannot dispatch GitHub accidentally.
- [ ] GitHub automated test-run creation, dispatch, rerun, and ingestion pass regression testing.
- [ ] Manual test runs pass regression testing.
- [ ] Shared declarations and OpenAPI are regenerated and contain no Bamboo runtime contract.
- [ ] Full test, typecheck, and build commands pass, apart from separately documented pre-existing issues.
- [ ] Remaining `bamboo`/`expedio` search matches are reviewed and limited to approved historical artifacts and this plan.

## Notes for the Implementer

- The worktree may contain unrelated user changes. Stage and commit only Bamboo-retirement files.
- Read root `DESIGN.md` before any frontend implementation.
- Use `rg` to check every deleted symbol before removing shared helpers.
- Prefer several focused, reversible commits: credentials, suite mappings, run execution/ingest, migration, shared/frontend, Expedio, docs.
- Do not delete old migrations merely to make the residual search empty.
- Do not classify old automated Bamboo runs as GitHub by default.
- Do not delete test-run results or object-storage artifacts when deleting Bamboo build metadata.
- Do not remove Bitbucket fields without explicit approval.
