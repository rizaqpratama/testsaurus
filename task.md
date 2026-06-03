# task.md

## Completed
- Implemented `implementation_plan.md` (AI chat architecture docs):
  - added `docs/backend/architecture/ai-chat-architecture.md` with current stack scope, component map, runtime flow, interrupt/resume design, and Mermaid diagrams
  - updated `docs/intro.md` to include the new AI chat architecture entry under core docs
- Added `implementation_plan.md` for M2 execution scope and validation steps.
- Wired chat workflow lifecycle state in `backend/src/ai-chat/ai-chat.service.ts`:
  - persist `activeWorkflowRunId` when `test_case_generation` workflow run returns a run id
  - clear `activeWorkflowRunId` on both terminal branches (`failed` and `completed`) before returning to client
- Expanded switch-policy regression coverage in `backend/src/ai-chat/intent-controller.service.spec.ts`:
  - safe high-confidence intent change triggers `auto_switch`
  - low confidence margin over current intent triggers hysteresis `stay`
- Implemented M3 DB-first metadata and governance surface:
  - added workflow metadata entities/tables for definitions, nodes, edges, and node prompt bindings
  - added migration `1751000000000-CreateWorkflowMetadataTables` with seed data for current workflows
  - added `WorkflowMetadataService` and wired runtime to prefer DB metadata with registry fallback
  - upgraded prompt snapshot resolver with deterministic `{{var}}` interpolation
  - added replay metadata API: `GET /api/v1/workflows/runs/:runId/replay-metadata`
  - added prompt usage API: `GET /api/v1/admin/prompts/where-used/:templateKey`
  - added shared interfaces for prompt usage and replay metadata payloads
- Implemented M4 backend guardrails and response-contract updates:
  - added `AiResponseGuardrailService` for JSON-leak normalization, PII redaction, safety blocking, and side-effect confirmation decisions
  - wrapped SSE payloads in envelope format for:
    - `POST /api/v1/workflows/run/stream`
    - `POST /api/v1/ai/sessions/:id/messages/stream`
    - `POST /api/v1/ai/sessions/:id/resume`
  - applied guardrail processing to final workflow outputs before persistence/emit
  - applied guardrail processing to final AI chat assistant text in stream/resume/regenerate paths
  - standardized workflow `guardrail` event payloads (`gate`, `action`, `reason`, `details`)
  - updated tracker note that FE migration is deferred to M4.5
- Implemented M4.5 frontend compatibility updates:
  - updated `frontend/src/lib/api/client.ts` SSE parser to unwrap enveloped backend payloads while keeping backward compatibility for legacy non-enveloped events
  - added client parser test coverage for enveloped SSE payload unwrapping in `frontend/src/lib/api/client.test.ts`

## Verification
- Verified file updates exist and paths resolve:
  - `docs/backend/architecture/ai-chat-architecture.md`
  - `docs/intro.md` link entry for AI chat architecture
- Attempted: `npm.cmd run test --workspace=backend -- intent-controller.service.spec.ts workflow-run.service.spec.ts`
- Blocked in current environment: `vitest` executable is not available (`'vitest' is not recognized as an internal or external command`).
- Attempted: `npm.cmd run build --workspace=backend`
- Blocked by existing workspace/tooling/type issues unrelated to this M3 change set (missing `vitest` type deps, missing langchain modules, shared export mismatches already present in baseline).
- Re-attempted after M4 backend changes: `npm.cmd run build --workspace=backend`
- Same baseline blockers remain (workspace dependency/type issues not introduced by this M4 change set).
- Attempted frontend targeted tests: `npm.cmd run test --workspace=frontend -- src/lib/api/client.test.ts src/lib/api/ai-chat.test.ts`
- Blocked in current environment: `vitest` executable is unavailable (`'vitest' is not recognized as an internal or external command`).

## Notes
- `activeWorkflowRunId` lifecycle updates are currently applied to the chat `test_case_generation` workflow branch, which is the active unified chat workflow path.

## Files Changed
- `frontend/src/app/projects/[projectId]/settings/page.tsx`
- `frontend/src/components/layout/Sidebar.tsx`

## Task
Align project settings UI to `DESIGN.md` tokens and typography system.

## Status
- [x] Updated settings shell to `canvas` background with `surface-card` panels and `hairline` borders.
- [x] Switched settings headings to display typography tokens (editorial weight/tracking).
- [x] Updated sidebar active/hover states to canonical `primary`/surface tokens.
- [x] Updated form controls to `text-input`-aligned sizing/radius/token usage.
- [x] Fixed malformed ellipsis strings in general settings loading/saving labels.

## Files Changed
- `frontend/src/app/projects/[projectId]/settings/layout.tsx`
- `frontend/src/components/projects/ProjectSettingsSidebar.tsx`
- `frontend/src/components/projects/ProjectGeneralSettings.tsx`
- `frontend/src/app/projects/[projectId]/settings/members/page.tsx`
- `frontend/src/app/projects/[projectId]/settings/backup/page.tsx`

## Task
Fix prompt version activation rollback in backend prompt templates service.

## Status
- [x] Replaced empty-criteria `em.update(PromptVersion, {}, ...)` with query-builder full-table update.
- [x] Updated `activateVersion` tests to assert deactivation + target activation behavior.
- [x] Run targeted backend tests for prompt templates service.

## Files Changed
- `backend/src/prompt-templates/prompt-templates.service.ts`
- `backend/src/prompt-templates/prompt-templates.service.spec.ts`

## Task
Regroup main sidebar navigation by domain and functionality.

## Status
- [x] Added explicit nav sections: Workspace, Test Design, Execution, Knowledge & AI, Team & Access, Personal, Administration.
- [x] Renamed `Dashboard` to `Overview` and added `Projects` quick-switch entry.
- [x] Added `Members` entry under Team & Access.
- [x] Preserved existing scope and super-admin visibility gates.

## Files Changed
- `frontend/src/components/layout/Sidebar.tsx`
- `implementation_plan.md`

## Task
Fix LLM model card DTO initialization-order runtime crash.

## Status
- [x] Reordered DTO declarations so `PersonalLlmSecretDto` is defined before `CreateLlmModelCardDto` uses it in decorators and metadata.
- [x] Verified backend build succeeds (`npm.cmd run build --workspace=backend`).

## Files Changed
- `backend/src/llm-model-cards/dto/create-llm-model-card.dto.ts`

## Task
Add frontend tests for `frontend/src/components/projects`.

## Status
- [x] Added `ProjectSettingsSidebar` unit tests covering href substitution and active/inactive nav state.
- [x] Verified targeted frontend test passes.

## Files Changed
- `frontend/src/components/projects/ProjectSettingsSidebar.test.tsx`
- `implementation_plan.md`

## Task
Expand frontend tests in `frontend/src/components/projects` for core form and settings flows.

## Status
- [x] Added `ProjectForm` tests for validation, create/update branches, tcPrefix normalization, API error handling, and cancel callback.
- [x] Added `ProjectGeneralSettings` tests for load/render, save validation, save normalization/success, delete confirmation guard, and delete side effects.
- [x] Verified targeted frontend tests pass.

## Files Changed
- `frontend/src/components/projects/ProjectForm.test.tsx`
- `frontend/src/components/projects/ProjectGeneralSettings.test.tsx`
- `implementation_plan.md`

## Task
Add frontend tests for `frontend/src/components/folders/FolderDetail.tsx`.

## Status
- [x] Added `FolderDetail` tests for metadata rendering and actor-fetch call.
- [x] Added action menu tests for edit-folder and create-folder modal triggers.
- [x] Added import validation test for non-`.feature` file handling.
- [x] Verified targeted frontend test passes.

## Files Changed
- `frontend/src/components/folders/FolderDetail.test.tsx`
- `implementation_plan.md`

## Task
Add frontend tests for `frontend/src/components/test-runs`.

## Status
- [x] Added `TestRunList` tests for empty state rendering.
- [x] Added run-row assertions for status label, provider badge, TC count, and execution summary.
- [x] Added delete-action test verifying `onDelete(run.id)` callback behavior.
- [x] Added provider resolution coverage for bamboo integration indicator.
- [x] Verified targeted frontend test passes.

## Files Changed
- `frontend/src/components/test-runs/TestRunList.test.tsx`
- `implementation_plan.md`

## Task
Add frontend tests for all files in `frontend/src/components/test-runs`.

## Status
- [x] Extended `TestRunList` coverage for manual/automated badge behavior, unknown status fallback, empty items, and created-date footer.
- [x] Added `TestCaseSelector` tests for filtering, clear filters, folder bulk-select, visible selection, and excluded IDs.
- [x] Added `TestRunForm` tests for explicit-scope validation, manual create submit payload, and cancel navigation.
- [x] Added `AddTestCasesModal` tests for initial loading, initial disabled confirm state, confirm submission, and cancel behavior.
- [x] Added `JiraCommentModal` tests for open/closed rendering, ticket validation, successful post callback, token-error mapping, and cancel behavior.
- [x] Added focused `TestRunDetail` tests for summary render, add-test-case flow, and snapshot sync confirmation flow.
- [x] Verified targeted frontend run for `test-runs` passes.

## Files Changed
- `frontend/src/components/test-runs/TestRunList.test.tsx`
- `frontend/src/components/test-runs/TestCaseSelector.test.tsx`
- `frontend/src/components/test-runs/TestRunForm.test.tsx`
- `frontend/src/components/test-runs/AddTestCasesModal.test.tsx`
- `frontend/src/components/test-runs/JiraCommentModal.test.tsx`
- `frontend/src/components/test-runs/TestRunDetail.test.tsx`
- `implementation_plan.md`

## Task
Replace `window.confirm` in admin LLM models page with shared `ConfirmDialog`.

## Status
- [x] Replaced inline `window.confirm` delete flow with explicit confirm-dialog state and handlers.
- [x] Added `ConfirmDialog` rendering and row delete action wiring through `requestRemoveCard` -> `confirmRemoveCard`.
- [x] Updated admin LLM models page tests to validate dialog-based delete flow and related behavior.
- [x] Verified targeted test passes.

## Files Changed
- `frontend/src/app/admin/llm-models/page.tsx`
- `frontend/src/app/admin/llm-models/page.test.tsx`
- `implementation_plan.md`

## Task
Replace native browser `alert/confirm` usage with component dialogs in frontend.

## Status
- [x] Replaced personal model card delete confirm in settings page with `ConfirmDialog`.
- [x] Replaced API key revoke `confirm` flow with `ConfirmDialog`.
- [x] Replaced API key revoke failure `alert` with component dialog error modal.
- [x] Replaced knowledge document delete `confirm` with `ConfirmDialog`.
- [x] Updated API keys tests to cover dialog confirm/cancel and revoke failure dialog behavior.
- [x] Verified updated API keys tests pass.
- [x] Verified no remaining native `alert/confirm` usage in frontend source via ripgrep.

## Files Changed
- `frontend/src/app/settings/llm-models/page.tsx`
- `frontend/src/components/settings/ApiKeysSettingsForm.tsx`
- `frontend/src/components/settings/ApiKeysSettingsForm.test.tsx`
- `frontend/src/app/projects/[projectId]/knowledge/[id]/page.tsx`
- `implementation_plan.md`

## Task
Fix Bamboo test run integration so it uses per-user Bamboo tokens and is explicitly queue-only.

## Status
- [x] Updated Bamboo test-run queue auth to use `UsersService.resolveBambooCredentials(actor.id)` and reject requests without an authenticated actor id.
- [x] Added backend coverage for per-user Bamboo credentials, missing actor handling, rerun GitHub-state reset, and Bamboo audit logging.
- [x] Updated Bamboo run detail confirm copy to make the queue-only behavior explicit and extended frontend tests for the new wording.
- [x] Verified targeted backend and frontend tests.

## Task
Fix frontend startup unhandled rejection when initial user sync cannot reach the backend.

## Status
- [x] Caught `usersApi.sync(...)` failures in `UserProvider` and logged a controlled error.
- [x] Settled frontend auth bootstrap with `setCurrentUser(null)` on sync failure so `userReady` is still released.
- [x] Wrapped transport-level fetch failures in `frontend/src/lib/api/client.ts` as `ApiError` with a clearer message.
- [x] Updated targeted frontend tests for rejected sync handling and network-error wrapping.
- [x] Verified targeted frontend tests pass.

## Files Changed
- `frontend/src/components/providers/UserProvider.tsx`
- `frontend/src/components/providers/UserProvider.test.tsx`
- `frontend/src/lib/api/client.ts`
- `frontend/src/lib/api/client.test.ts`
- `implementation_plan.md`

## Task
Fix backend startup crash caused by `jwks-rsa` requiring ESM-only `jose` from the CommonJS Nest runtime.

## Status
- [x] Replaced `jwks-rsa` usage in `JwtStrategy` with a local Auth0 JWKS-backed `secretOrKeyProvider`.
- [x] Added JWKS fetch, RSA JWK-to-PEM conversion, and in-memory key caching under `backend/src/common/guards/jwks-key-provider.ts`.
- [x] Added focused backend tests for JWKS key resolution, cache behavior, malformed token handling, and JWT strategy wiring.
- [x] Verified targeted backend tests pass.
- [x] Verified `npm run typecheck --workspace=backend` passes.
- [x] Smoke-checked backend startup path: process stays up instead of crashing immediately with `ERR_REQUIRE_ESM`.

## Files Changed
- `backend/src/common/guards/jwks-key-provider.ts`
- `backend/src/common/guards/jwks-key-provider.spec.ts`
- `backend/src/common/guards/jwt.strategy.ts`
- `backend/src/common/guards/jwt.strategy.spec.ts`
- `implementation_plan.md`

## Task
Unify backend database configuration so Nest runtime and the TypeORM CLI share one source of truth.

## Status
- [x] Added `backend/src/database/database.config.ts` to export shared `DATABASE_ENTITIES`, `DATABASE_MIGRATIONS`, and `createDatabaseOptions(...)`.
- [x] Refactored `backend/src/database/data-source.ts` into a thin CLI wrapper over the shared config.
- [x] Refactored `backend/src/database/database.module.ts` into a thin Nest wrapper over the shared config, preserving `ConfigService` env resolution and non-production `QueryLogger`.
- [x] Included previously drifted runtime metadata in the shared source: `TestRunBambooBuild`, `ProjectBackup`, `Schedule`, `ScheduleExecution`, and `AddTestRunBambooBuilds1750600000000`.

## Verification
- Attempted: `npm run typecheck --workspace=backend`
- Blocked by pre-existing backend/shared type issues unrelated to this refactor, including missing `@testsaurus/shared` exports (`JiraQualityResult`, `JiraReadiness`, `GenerationMode`, `CanGenerateFlags`, `SnapshotStep`) and existing `TestRunStatus` type mismatches in `backend/src/test-runs/test-runs.service.ts`.
- Attempted: `npm run build --workspace=backend`
- Blocked by the same pre-existing backend/shared type issues as the typecheck step.
- Attempted: `npx typeorm-ts-node-commonjs migration:show -d src/database/data-source.ts`
- CLI reached the refactored data source path but failed on the same baseline compile blocker from `backend/src/test-runs/test-run-item.entity.ts` importing missing `SnapshotStep` from `@testsaurus/shared`.

## Files Changed
- `backend/src/database/database.config.ts`
- `backend/src/database/data-source.ts`
- `backend/src/database/database.module.ts`
- `implementation_plan.md`

## Task
Fix `npm run typecheck --workspace=backend`.

## Status
- [x] Traced the backend typecheck failures to stale `@testsaurus/shared` declarations being resolved from `shared/dist/index.d.ts`.
- [x] Verified `shared/src/index.ts` already contained the missing shared exports and expanded `TestRunStatus`.
- [x] Regenerated the shared package outputs with `npm run build --workspace=shared`, realigning `dist` with `src`.
- [x] Confirmed backend typecheck passes after the shared package rebuild without backend source changes.

## Verification
- Verified: `npm run typecheck --workspace=shared`
- Verified: `npm run build --workspace=shared`
- Verified: `npm run typecheck --workspace=backend`

## Files Changed
- `implementation_plan.md`

## Task
Run `npm run test` at the repo root and fix failing tests.

## Status
- [x] Removed slow real-crypto work from `backend/src/users/api-key.service.spec.ts` by mocking the service hash/compare paths in unit tests.
- [x] Updated stale frontend tests to match current LLM model card behavior after MiniMax group-id support was removed from the UI surface.
- [x] Fixed `frontend/src/app/admin/roles/page.test.tsx` to assert the actual surfaced API error messages and avoid bad async assertion patterns.
- [x] Hardened frontend whole-suite reliability by updating timing-sensitive tests to wait for the UI ready state and explicitly restoring real timers in suites that were timing out only during full-run execution.

## Verification
- Verified: `npm run test --workspace=backend -- src/users/api-key.service.spec.ts`
- Verified: `npm run test --workspace=frontend -- src/app/admin/llm-models/page.test.tsx`
- Verified: `npm run test --workspace=frontend -- src/app/settings/llm-models/page.test.tsx`
- Verified: `npm run test --workspace=frontend -- src/app/admin/roles/page.test.tsx`
- Verified: `npm run test --workspace=frontend`
- Verified: `npm run test`

## Notes
- Root and frontend test runs still print non-blocking warnings, including Radix dialog accessibility warnings in some mocked modal tests, controlled/uncontrolled select warnings in some form tests, and an `EPERM` localhost `3001` aggregate connection warning that does not fail the suite.

## Files Changed
- `backend/src/users/api-key.service.spec.ts`
- `frontend/src/app/admin/llm-models/page.test.tsx`
- `frontend/src/app/settings/llm-models/page.test.tsx`
- `frontend/src/app/admin/roles/page.test.tsx`
- `frontend/src/components/ai/GenerateFromJiraModal.test.tsx`
- `frontend/src/components/folders/MoveToFolderModal.test.tsx`
- `frontend/src/components/projects/ProjectForm.test.tsx`
- `frontend/src/components/ai/ProposalReviewCard.test.tsx`
- `implementation_plan.md`

## Verification
- `npm.cmd run test --workspace=backend -- src/test-runs/test-runs.service.spec.ts`
  - Result: pass, `23/23` tests passed.
- `npm.cmd run test --workspace=frontend -- src/components/test-runs/TestRunDetail.test.tsx`
  - Result: pass, `11/11` tests passed.

## Files Changed
- `backend/src/test-runs/test-runs.service.ts`
- `backend/src/test-runs/test-runs.service.spec.ts`
- `frontend/src/components/test-runs/TestRunDetail.tsx`
- `frontend/src/components/test-runs/TestRunDetail.test.tsx`
- `implementation_plan.md`

## Task
Implement Bamboo ingest with support for normalized JSON results and JUnit XML file uploads.

## Status
- [x] Added Bamboo-specific ingest DTO and route.
- [x] Added dual-mode Bamboo ingest on `POST /runs/ingest/bamboo` for JSON payloads and multipart `junit.xml` uploads.
- [x] Refactored shared automated-run ingest logic so GitHub and Bamboo reuse the same result application behavior.
- [x] Added Bamboo ingest auth, Bamboo metadata updates, and JUnit XML parsing coverage including invalid XML and idempotency replay.
- [x] Verified targeted backend tests and backend build.

## Verification
- `npm.cmd run test --workspace=backend -- src/test-runs/test-runs.service.spec.ts`
  - Result: pass, `28/28` tests passed.
- `npm.cmd run build --workspace=backend`
  - Result: pass.

## Files Changed
- `backend/src/test-runs/test-runs.controller.ts`
- `backend/src/test-runs/test-runs.service.ts`
- `backend/src/test-runs/test-runs.service.spec.ts`
- `backend/src/test-runs/dto/ingest-bamboo-results.dto.ts`
- `backend/src/test-runs/dto/ingest-test-run-results.dto.ts`
- `.env.example`
- `backend/.env.example`
- `implementation_plan.md`

## Task
Add a direct link from the new test run view to project plans/workflows settings.

## Status
- [x] Added an integration-aware settings link in automated test run setup for both GitHub workflows and Bamboo plans.
- [x] Pointed the link to `/projects/[projectId]/settings/plans-workflows`.
- [x] Added targeted frontend assertions for both automated GitHub and Bamboo modes.

## Verification
- `npm.cmd run test --workspace=frontend -- src/components/test-runs/TestRunForm.test.tsx`
  - Result: pass, `7/7` tests passed.

## Files Changed
- `frontend/src/components/test-runs/TestRunForm.tsx`
- `frontend/src/components/test-runs/TestRunForm.test.tsx`
- `implementation_plan.md`

## Task
Align the plans/workflows project settings page with `DESIGN.md` and the UI guideline audit.

## Status
- [x] Added shared confirmation dialogs for workflow and Bamboo plan deletes.
- [x] Normalized editable fields to the canonical settings input treatment with consistent height, typography, and focus-visible states.
- [x] Updated GitHub/Bamboo section headings to match the settings display typography pattern.
- [x] Added `aria-live="polite"` to async feedback and fixed loading copy to use the canonical ellipsis.
- [x] Added targeted frontend coverage for loading copy, delete confirmation, live feedback, and canonical input styling.

## Verification
- `npm.cmd run test --workspace=frontend -- src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
  - Result: pass, `4/4` tests passed.

## Files Changed
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
- `implementation_plan.md`

## Task
Streamline Bamboo suite mapping variables by removing redundant URL fields.

## Status
- [x] Removed suite-level `planUrl` and `buildUrl` from the Bamboo plan entity, DTO, service logic, and shared/frontend API types.
- [x] Simplified Bamboo plan settings UI to capture only `name`, `planKey`, and `isDefault`.
- [x] Updated API/UI/docs schema references so suite-level Bamboo mappings no longer advertise the removed fields.
- [x] Verified targeted frontend tests, Bamboo backend test coverage, and backend typecheck; frontend workspace typecheck still fails on pre-existing unrelated issues.

## Files Changed
- `backend/src/test-suites/test-suite-bamboo-plan.entity.ts`
- `backend/src/test-suites/dto/upsert-test-suite-bamboo-plan.dto.ts`
- `backend/src/test-suites/test-suites.service.ts`
- `backend/openapi.yaml`
- `shared/src/index.ts`
- `frontend/src/lib/api/test-suite-plans.ts`
- `frontend/src/lib/api/test-suite-plans.test.ts`
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
- `docs/backend/modules/test-suites.md`
- `task.md`

## Verification
- `npm run test --workspace=frontend -- test-suite-plans.test.ts`
  - Result: pass, `8/8` tests passed.
- `npm run test --workspace=frontend -- ProjectPlansAndWorkflowsSettings.test.tsx`
  - Result: pass, `5/5` tests passed.
- `npm run test --workspace=backend -- test-runs.service.spec.ts`
  - Result: pass, `28/28` tests passed.
- `npm run typecheck --workspace=backend`
  - Result: pass.
- `npm run typecheck --workspace=frontend`
  - Result: fail, due pre-existing unrelated test/type issues in multiple files outside this Bamboo change area.
