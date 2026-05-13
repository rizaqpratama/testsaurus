Implementation Plan

Status Legend: [DONE], [IN PROGRESS], [PENDING]

- [DONE] Phase 1: Schema + Migration (non-destructive)
  - Implemented with direct `Folder -> TestSuite` FK (`folders.testSuiteId`), no junction table.
  - Completed:
    - `test_suites` table + default suite bootstrap/backfill.
    - `test_runs` extended with suite execution and GitHub correlation columns.
    - `test_run_snapshots` table added.
    - `test_run_items` extended with snapshot/result columns.
    - backfill of existing `test_runs.testSuiteId` to default suite per project.
  - Key files:
    - `backend/src/database/migrations/1747000000000-CreateTestSuites.ts`
    - `backend/src/database/migrations/1749000000000-ExtendTestRunsForSuiteExecution.ts`
    - `backend/src/test-runs/*`

- [DONE] Phase 2: TestSuite CRUD + basic suite settings
  - Completed:
    - CRUD endpoints for test suites in project context.
    - Basic UI wiring for suite selection and suite create/update.
    - Deletion guards: cannot delete default suite, cannot delete suite with folders.
    - GitHub settings fields persisted on TestSuite:
      - `githubInstallationId`, `githubRepoUrl`, `githubRepoOwner`, `githubRepoName`, `defaultBranch`, `workflowFile`.
  - Key files:
    - `backend/src/test-suites/*`
    - `backend/src/database/migrations/1749100000000-AddGithubFieldsToTestSuites.ts`
    - `frontend/src/lib/api/test-suites.ts`
    - `frontend/src/components/test-suites/TestSuiteForm.tsx`

- [DONE] Phase 2.b: Integration URL fields
  - Completed:
    - Bamboo URL fields added on TestSuite (`bambooPlanUrl`, `bambooBuildUrl`).
    - Bitbucket URL field added on TestSuite (`bitbucketUrl`).
  - Key files:
    - `backend/src/database/migrations/1749200000000-AddBambooAndBitbucketUrlsToTestSuites.ts`
    - `backend/src/test-suites/test-suite.entity.ts`
    - `frontend/src/components/test-suites/TestSuiteForm.tsx`
    - `frontend/src/lib/api/test-suites.ts`
    - `shared/src/index.ts`

- [DONE] Phase 3: TestRun Domain Refactor
  - Extend run creation to support:
    - executionMode (manual|automated)
    - scope + scopeFilter JSON
    - status lifecycle (created -> pending/running/ingesting/completed/...)
  - Completed:
    - Backward-compatible create/update payload support in backend and frontend API.
    - Status transition guard map added in backend service.
    - Create Test Run UI supports suite selection, execution mode, scope type (selected/full), and branch/commit for automated mode.
    - Test run list/detail status UI updated for full lifecycle labels/colors.
    - Test case selector in run creation is suite-aware.
  - Key files:
    - backend/src/test-runs/*
    - frontend/src/lib/api/test-runs.ts
    - frontend/src/app/projects/[projectId]/test-runs/*
    - frontend/src/components/test-runs/*
- [DONE] Phase 4: Snapshot-at-Trigger
  - Add snapshot service that freezes in-scope test cases at run start/dispatch time.
  - Store title/content/tags/folder into TestRunSnapshot.
  - Completed:
    - Snapshot rows are created at run creation time.
    - Snapshot content stored with raw content strategy (`snapshotSteps = { rawContent: ... }`).
    - Run items are linked to snapshots and include copied snapshot fields.
  - Key files:
    - backend/src/test-runs/test-runs.service.ts
    - backend/src/test-runs/test-run-snapshot.entity.ts
    - backend/src/test-runs/test-run-item.entity.ts
- [DONE] Phase 5: Manual Run Wiring
  - Completed:
    - Manual execution flow bridged into `TestRunItem` updates with run-scoped endpoint support.
    - Added endpoint:
      - `PATCH /api/runs/{runId}/items/{itemId}`
    - Manual run lifecycle reconciliation implemented for item update/add/remove:
      - `status` transitions (`not_started` <-> `in_progress` -> `completed`)
      - `startedAt`/`finishedAt` timestamp management
    - Run execution summary returned from run-scoped item update API.
    - Frontend run detail and individual execution page wired to run-scoped updates.
    - Service test coverage expanded for add/remove reconciliation paths.
  - Key files:
    - backend/src/test-runs/*
    - backend/src/test-runs/test-runs.controller.ts
    - backend/src/test-runs/test-runs.service.ts
    - backend/src/test-runs/test-runs.service.spec.ts
    - frontend/src/lib/api/test-runs.ts
    - frontend/src/components/test-runs/TestRunDetail.tsx
    - frontend/src/app/projects/[projectId]/test-runs/[runId]/test-cases/[testCaseId]/page.tsx
- [DONE] Phase 6: GitHub App Connection (Settings + Persistence)
  - Store suite-level GitHub config:
    - installationId, repo owner/name, branch, workflow file
  - Add connect/disconnect flow with OAuth install redirect flow.
  - Add repository validation and connectivity checks in suite settings flow.
  - Progress:
    - Backend endpoints added for connect start/complete, validate, and disconnect.
    - Frontend suite settings wired with Connect/Validate/Disconnect actions.
    - Frontend callback route added at `/github/callback` to finalize installation binding.
    - Env placeholders added for `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`.
  - Checks publishing strategy confirmed:
    - Use GitHub Checks API check name: `Testsaurus` (single canonical check).
  - Likely files:
    - backend/src/test-suites/*
    - frontend/src/components/test-suites/*
    - frontend/src/app/github/callback/page.tsx
- [DONE] Phase 7: Trigger Dispatch (Testsaurus -> GitHub)
  - Dispatch workflow via GitHub App installation token.
  - Persist githubRunId, githubWorkflowUrl, status transitions.
  - Progress:
    - Dispatch endpoint added: `POST /api/test-runs/{id}/github/dispatch`.
    - Backend dispatch flow implemented with GitHub App JWT -> installation token -> `workflow_dispatch`.
    - Automated run transitions to `pending` on dispatch and persists correlation fields when discoverable.
    - Frontend run detail includes `Trigger GitHub Build` action for automated runs.
  - Likely files:
    - new module: backend/src/github/*
    - integrate in backend/src/test-runs/*
- [DONE] Phase 8: Ingest Endpoint (GitHub -> Testsaurus)
  - Add POST /api/runs/ingest with bearer auth and idempotency.
  - Merge payload results against snapshots:
    - matched -> TestRunItem
    - unmatched -> unmatched
    - missing -> skipped
  - Finalize summary + status.
  - Progress:
    - Ingest endpoint added: `POST /api/runs/ingest` with bearer token validation.
    - Durable idempotency key support added (`x-idempotency-key` header or payload field) via persisted `test_run_ingests` records.
    - Result merge implemented by `testCaseId` first, then snapshot/test title fallback.
    - Missing in payload now marked `skipped` when still `not_executed`.
    - Run finalization sets status and completion timestamps.
    - GitHub Checks API publish integrated with canonical check name `Testsaurus`.
    - Check run correlation hardened with persisted `test_runs.githubCheckRunId` and update-on-ingest behavior.
    - Unmatched ingest titles are now persisted on `test_run_ingests.unmatchedTitles` (combined from payload `unmatchedTitles` and unmatched result titles).
  - Likely files:
    - new controller/service under backend/src/test-runs or backend/src/github
    - DTOs in backend/src/test-runs/dto/*
- [DONE] Phase 9: Run Filters + UI Enhancements
  - Add backend query filters:
    - suiteId, status, executionMode, branch, date range, trigger source
  - Add filter controls in run list UI.
  - Completed:
    - Backend query DTO with pagination, filtering by suiteId/status/executionMode/branch/date range/text search.
    - Paginated `findByProject` returning `{ data, meta: { page, limit, total, pages } }`.
    - Frontend filter bar with search, status, execution mode, suite, and date range filters.
    - Frontend pagination controls (previous/next with page indicator).
    - Test run execution status UI uses Lucide icons for both run summary status chips and test run item status dropdowns.
  - Key files:
    - backend/src/test-runs/dto/query-test-run.dto.ts
    - backend/src/test-runs/test-runs.controller.ts
    - backend/src/test-runs/test-runs.service.ts
    - frontend/src/lib/api/test-runs.ts
    - frontend/src/app/projects/[projectId]/test-runs/page.tsx
    - frontend/src/components/test-runs/TestRunDetail.tsx
- [PENDING] Phase 10: Timeout + Reliability
  - Scheduled job marks stale pending/running runs as timed_out.
  - Retry-safe ingest and dispatch.
  - Audit log entries for trigger/ingest transitions.
  - Likely files:
    - backend/src/scheduler/* or existing schedule module
    - backend/src/test-runs/*

Cross-Cutting Guardrails
- Preserve all existing data; no destructive migration.
- Feature-flag new GitHub execution paths until stable.
- Add integration tests for:
  - migration backfill
  - snapshot correctness
  - ingest idempotency
  - status transitions
  - run summary calculations.

Recommended Execution Order in This Repo
1) Move folder across suites UX + API affordances
2) Manual run bridge
3) GitHub App connect/disconnect + repo validation (Phase 6)
4) Ingest endpoint
5) GitHub dispatch
6) Run filtering UI/API
7) Timeout job + hardening

## Task: Add script to generate high-quality OpenAPI YAML (requests + responses)

RequestFeedback = true

### Problem
Current docs generation flow is not explicit/repeatable, and generated output appears biased toward request payloads with weaker response documentation.

### Proposed Solution
1. Add a backend script `backend/scripts/generate-openapi.ts` that boots the Nest app context and exports OpenAPI to `backend/openapi.yaml`.
2. In the script, build the Swagger document with explicit options (`deepScanRoutes`, stable operation IDs, and full schema generation) and write YAML deterministically.
3. Add npm script command in `backend/package.json` and root passthrough command so generation is one command.
4. Add a lightweight “authoring skill” doc for API docs quality (response DTOs + decorators checklist) so spec generation includes more than request bodies.

### Why this should fix your issue
- Generation becomes source-of-truth from runtime module metadata instead of stale manual YAML.
- A docs-quality checklist ensures endpoint responses are annotated (status codes, response DTOs, envelopes), which is the main reason specs often only show request schema.

### Files to Add/Modify
- Add: `backend/scripts/generate-openapi.ts`
- Modify: `backend/package.json` (add script)
- Modify: root `package.json` (optional workspace command)
- Add: `dev-docs/openapi-authoring-checklist.md` ("skill" style checklist for rich response docs)

### Trade-offs / Risks
- If controllers lack response decorators/typed returns, generator cannot infer complete response schemas automatically.
- May require incremental controller annotation follow-up for full fidelity.

### Validation (post-approval)
1. Run generator script.
2. Confirm `backend/openapi.yaml` includes response schemas across sample endpoints.
3. Verify Scalar `/reference` renders updated responses.

---

## Task: Sync DESIGN.md typography scale with frontend/src/app/globals.css

RequestFeedback = true

### Problem
`frontend/src/app/globals.css` typography token sizes were resized, but `DESIGN.md` still documents the old text scale in its `typography` token block and hierarchy table.

### Proposed Solution
1. Update `DESIGN.md` `typography:` token values to match current `:root` typography sizes in `frontend/src/app/globals.css`.
2. Keep non-size properties (weights, line heights, spacing, usage notes) unchanged unless they directly conflict with the resized scale.
3. Update the typography hierarchy table sizes so design documentation and implementation are aligned.

### Files to Modify
- `DESIGN.md`

### Validation (post-approval)
1. Compare `DESIGN.md` typography sizes against `frontend/src/app/globals.css` `:root` tokens:
   - `--display-mega`, `--display-lg`, `--display-md`, `--display-sm`
   - `--title-md`, `--title-sm`
   - `--body-md`, `--body-tracked`, `--body-sm`
   - `--caption`, `--caption-uppercase`
   - `--code-size`, `--button-size`, `--nav-link-size`
2. Confirm all size values match exactly.
