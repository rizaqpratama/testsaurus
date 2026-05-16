# Task Tracking

## Task
Restore two missing UI capabilities after ui-revamp merge:
1. Project Backup & Restore in project settings.
2. Prompt management navigation for super-admin.

## Status
- [x] Restored `ProjectBackupSettings` import/render in project settings page.
- [x] Changed section 3 from `Export (soon)` back to `Backup & Restore` with `#backup` anchor.
- [x] Restored super-admin sidebar `Prompts` nav item linking to `/admin/prompts`.
- [x] Preserved ui-revamp design-token styling.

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
