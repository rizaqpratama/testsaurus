## Task
Update the Jira generation modal (`Generate Test Cases from AC`) so Jira-source generation calls the Jira generation subgraph used by chat flow, and add explicit `profileId` support in that subgraph path.

## Current State
- Modal `handleGenerate()` always calls `aiGenerationApi.generate(...)`, which uses `workflowsApi.run(...)` with `workflowType: 'test_case_generation'`.
- Chat Jira generation path already uses `ParentChatGraphService.runJiraPipeline(...)` via `AiChatService.handleJiraPipelineStream(...)`, but there is no non-SSE REST endpoint for modal consumption.

## Task
Update the Jira generation modal (`Generate Test Cases from AC`) so Jira-source generation calls the Jira generation subgraph used by chat flow, and add explicit `profileId` support in that subgraph path.

## Current State
- Modal `handleGenerate()` always calls `aiGenerationApi.generate(...)`, which uses `workflowsApi.run(...)` with `workflowType: 'test_case_generation'`.
- Chat Jira generation path already uses `ParentChatGraphService.runJiraPipeline(...)` via `AiChatService.handleJiraPipelineStream(...)`, but there is no non-SSE REST endpoint for modal consumption.

## Objective
Replace native browser dialogs (`window.confirm`, `confirm`, `window.alert`, `alert`) in frontend production code with component-based dialogs.

## Findings
Native dialog usage in production files:
1. `frontend/src/app/settings/llm-models/page.tsx` uses `window.confirm` for personal card deletion.
2. `frontend/src/components/settings/ApiKeysSettingsForm.tsx` uses `confirm` for revoke and `alert` on revoke failure.
3. `frontend/src/app/projects/[projectId]/knowledge/[id]/page.tsx` uses `confirm` for delete.
- `frontend/src/components/settings/ApiKeysSettingsForm.test.tsx` currently mocks `window.confirm` and will need updates once revoke flow uses component dialogs.
- Shared `ConfirmDialog` exists and is suitable for confirm-style destructive actions.

## Execution Plan
1. Replace delete/revoke confirms with `ConfirmDialog`:
1. `settings/llm-models/page.tsx`: add `deleteTargetId` state, `requestDelete`, `confirmDelete`, and render `ConfirmDialog`.
2. `projects/.../knowledge/[id]/page.tsx`: add `confirmDeleteOpen` state and convert delete flow to dialog-confirm pattern.
3. `ApiKeysSettingsForm.tsx`: add `pendingRevokeId` state and convert revoke confirmation to `ConfirmDialog`.
2. Replace native `alert` usage in `ApiKeysSettingsForm.tsx`:
1. remove `alert('Failed to revoke API key.')`
2. surface failure using a dialog-style component (error dialog) or inline error state rendered in UI (preferred if we keep one dialog system). This pass will use a small dialog (`Dialog`) so no native alert remains.
3. Update tests impacted by revoke flow change:
1. `ApiKeysSettingsForm.test.tsx` remove `window.confirm` mocking.
2. adjust revoke tests to click `Revoke`, then click confirm-dialog confirm/cancel buttons.
3. assert failure path message/dialog behavior instead of native alert side effects.
4. Run targeted tests for changed areas.

## Scope
- Modify: `frontend/src/app/settings/llm-models/page.tsx`
- Modify: `frontend/src/components/settings/ApiKeysSettingsForm.tsx`
- Modify: `frontend/src/app/projects/[projectId]/knowledge/[id]/page.tsx`
- Modify: `frontend/src/components/settings/ApiKeysSettingsForm.test.tsx`

## Validation
- Command: `npm.cmd run test --workspace=frontend -- ApiKeysSettingsForm.test.tsx`
- Optional sanity command: `rg "window\.alert|window\.confirm|\balert\(|\bconfirm\(" frontend/src -n`
- Success criteria:
1. No native alert/confirm usage remains in frontend production code.
2. Updated tests pass.

## Trade-offs
- This introduces a small amount of dialog state in each component, but gives consistent UX and testability.

## Implementation Plan
1. Add a backend REST endpoint for modal use that invokes Jira subgraph directly:
   - Location: `AiChatController` (avoids module cycle between `AiGenerationModule` and `AiChatModule`).
   - Route: `POST /projects/:projectId/ai/generate-from-jira-subgraph`.
   - Input: `{ ticketId: string, folderId?: number, profileId?: number }`.
   - Behavior:
     - Resolve Jira creds with existing helper.
     - Call `ParentChatGraphService.runJiraPipeline({ jiraTicketId, projectId, actorId, jiraCreds, profileId, folderId })`.
     - Return normalized payload compatible with modal review: `{ proposals, suggestedBackground, references, jiraQualityResult, selectedFolderId }`.
2. Add `profileId` support in Jira subgraph invocation and nodes:
   - Extend `ParentChatGraphService.runJiraPipeline` input and invoke payload with `selectedProfileId` (+ optional `selectedFolderId`).
   - Update `applyProfileNode` in `jira-pipeline-nodes.ts`:
     - if `state.selectedProfileId` is set, load and use that profile first;
     - else keep existing fallback behavior (first profile).
   - Ensure downstream generation already consuming `state.selectedProfileId` continues unchanged.
3. Extend frontend API client:
   - Add `aiGenerationApi.generateFromJiraSubgraph(projectId, { ticketId, folderId?, profileId? })`.
4. Update modal generate behavior:
   - If source tab is `jira` and a ticket is available, call `generateFromJiraSubgraph`.
   - Keep `paste` source path on existing `aiGenerationApi.generate(...)` (AC-based workflow).
   - Reuse returned proposals in same review UI shape.
5. Verify:
   - Type check frontend/backend compile for touched files.
   - Confirm no behavioral change for paste-AC flow.

## Notes / Assumptions
- This change targets generation path only (not SSE/interrupt UI path).
- Workflow question result: in this repository, `workflowsApi.run(...)` is only visible on the frontend caller side; I could not find the backend `/workflows/run` implementation here, so whether that endpoint uses LLM cannot be proven from local code alone.

## RequestFeedback
true
