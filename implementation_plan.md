# Task
Run `npm run test` at the repo root and fix the failing tests.

## Current State
- Root `npm run test` currently fails under Turbo.
- Confirmed backend blocker:
  - `backend/src/users/api-key.service.spec.ts` has 7 failing tests, all timing out in `generate()`, `validate()`, and `onModuleDestroy()` flush coverage.
- Confirmed frontend failures surfaced before Turbo stopped:
  - `frontend/src/components/search/SearchDialog.test.tsx`
  - `frontend/src/components/folders/FolderDetail.test.tsx`
  - `frontend/src/components/settings/JiraSettingsForm.test.tsx`
  - `frontend/src/components/folders/FolderForm.test.tsx`
  - `frontend/src/components/settings/CreateApiKeyModal.test.tsx`
- There are also accessibility warnings around dialog content/title usage in some frontend components.

## Objective
- Make the root test run pass.
- Fix real implementation or test regressions without papering over failures by just increasing timeouts.

## Execution Plan
1. Fix the backend API key service/test timeout failures
   - inspect `ApiKeyService` hashing/compare/flush behavior against the spec expectations
   - remove the source of the long-running tests, likely by making the service testable without slow bcrypt work or by correcting lifecycle/flush behavior
   - verify with targeted backend test run

2. Fix the currently failing frontend tests
   - inspect each failing component/test pair
   - correct broken behavior or outdated test assumptions
   - address dialog accessibility requirements where the component is missing required title/description structure
   - verify with targeted frontend test runs for the affected files

3. Re-run the full root suite
   - run `npm run test`
   - confirm Turbo completes successfully across backend and frontend

## Scope
- `backend/src/users/api-key.service.ts`
- `backend/src/users/api-key.service.spec.ts`
- affected frontend component and test files for the current failures

## Validation
- targeted backend test for `api-key.service.spec.ts`
- targeted frontend tests for the failing files
- final `npm run test` at repo root

## Notes / Assumptions
- The backend timeout pattern strongly suggests expensive hashing/comparison work is happening in hot test paths and should be made deterministic/test-friendly.
- After the backend blocker is fixed, the frontend failure set may expand slightly because the first root run was interrupted after backend failure; I’ll handle any newly surfaced failures in the same pass.

## RequestFeedback
true
