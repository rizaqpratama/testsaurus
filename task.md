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
