# Implementation Plan

RequestFeedback: true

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
