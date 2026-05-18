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
Fix AI chat interrupt payload handling and clarification flow regressions.

## Status
- [x] Updated frontend stream event types to allow interrupt payload union (`PendingProposalsPayload | JiraQualityResult`).
- [x] Added frontend interrupt payload shape guards and routed Jira-quality interrupts to quality panel state.
- [x] Prevented backend proposal cache writes for non-proposal interrupt payloads.
- [x] Updated clarification flow to prefill answer template instead of auto-sending questions as answers.
- [x] Added/updated hook tests for proposal interrupt, Jira-quality interrupt, and clarification prefill behavior.
- [x] Verified targeted frontend hook tests pass.

## Files Changed
- `frontend/src/lib/api/ai-chat.ts`
- `frontend/src/components/ai/hooks/useChatMessages.ts`
- `frontend/src/components/ai/hooks/useChatMessages.test.ts`
- `backend/src/ai-chat/ai-chat.service.ts`
- `implementation_plan.md`
