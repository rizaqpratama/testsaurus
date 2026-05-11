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

- [PENDING] Phase 2.b: Integration URL fields
  - add Bamboo URL fields on TestSuite
  - add Bitbucket URL field on TestSuite

- [PENDING] Phase 3: TestRun Domain Refactor
  - Extend run creation to support:
    - executionMode (manual|automated)
    - scope + scopeFilter JSON
    - status lifecycle (created -> pending/running/ingesting/completed/...)
  - Keep old behavior backward-compatible.
  - Likely files:
    - backend/src/test-runs/*
    - frontend/src/lib/api/test-runs.ts
    - frontend/src/app/projects/[projectId]/test-runs/*
- [PENDING] Phase 4: Snapshot-at-Trigger
  - Add snapshot service that freezes in-scope test cases at run start/dispatch time.
  - Store title/content/tags/folder into TestRunSnapshot.
  - Likely files:
    - backend/src/test-runs/test-runs.service.ts
    - new: backend/src/test-runs/snapshot.service.ts
- [PENDING] Phase 5: Manual Run Wiring
  - Bridge current manual execution flow into TestRunItem updates.
  - Add endpoint:
    - PATCH /api/runs/{runId}/items/{itemId}
  - Ensure manual run can complete and compute summary.
  - Likely files:
    - backend/src/test-runs/*
    - frontend/src/components/test-runs/TestRunDetail.tsx
- [PENDING] Phase 6: GitHub App Connection (Settings + Persistence)
  - Store suite-level GitHub config:
    - installationId, repo owner/name, branch, workflow file
  - Add connect/disconnect flow UI placeholder first, then OAuth redirect flow.
  - Add repository validation and connectivity checks in suite settings flow.
  - Likely files:
    - backend/src/test-suites/*
    - frontend/src/components/projects/* (suite settings component)
- [PENDING] Phase 7: Trigger Dispatch (Testsaurus -> GitHub)
  - Dispatch workflow via GitHub App installation token.
  - Persist githubRunId, githubWorkflowUrl, status transitions.
  - Likely files:
    - new module: backend/src/github/*
    - integrate in backend/src/test-runs/*
- [PENDING] Phase 8: Ingest Endpoint (GitHub -> Testsaurus)
  - Add POST /api/runs/ingest with bearer auth and idempotency.
  - Merge payload results against snapshots:
    - matched -> TestRunItem
    - unmatched -> unmatched
    - missing -> skipped
  - Finalize summary + status.
  - Likely files:
    - new controller/service under backend/src/test-runs or backend/src/github
    - DTOs in backend/src/test-runs/dto/*
- [PENDING] Phase 9: Run Filters + UI Enhancements
  - Add backend query filters:
    - suiteId, status, executionMode, branch, date range, trigger source
  - Add filter controls in run list UI.
  - Likely files:
    - backend/src/test-runs/dto/*query*
    - frontend/src/app/projects/[projectId]/test-runs/page.tsx
    - frontend/src/components/test-runs/*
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
1) Phase 2.b integration URL fields (Bamboo/Bitbucket)
2) Move folder across suites UX + API affordances
3) Snapshot service
4) Manual run bridge
5) GitHub App connect/disconnect + repo validation (Phase 6)
6) Ingest endpoint
7) GitHub dispatch
8) Run filtering UI/API
9) Timeout job + hardening
