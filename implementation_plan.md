---
RequestFeedback: true
---

# Folder Detail Delete Action Plan

## Goal

Add a `Delete` action to the folder detail page at `/projects/[projectId]/folders/[folderId]` so a user can delete the current folder from the `Actions` menu. The delete must cascade through all descendant folders and all test cases contained in the deleted subtree.

## Current State

- `frontend/src/components/folders/FolderDetail.tsx` already renders the folder detail header and an `Actions` dropdown, but it does not expose a delete action.
- `frontend/src/components/test-cases/ProjectTree.tsx` already has a folder delete confirm flow and uses `foldersApi.delete(...)`.
- `frontend/src/lib/api/folders.ts` already exposes `foldersApi.delete(projectId, id)`.
- `backend/src/folders/folders.controller.ts` already exposes `DELETE /projects/:projectId/folders/:id`.
- `backend/src/folders/folders.service.ts` currently removes only the selected folder entity via `repo.remove(folder)` and does not explicitly remove descendants or their test cases.

## Proposed Changes

### 1. Make backend folder deletion explicitly remove the full subtree

Update `backend/src/folders/folders.service.ts` so `remove(projectId, id, actor)`:

- loads the project folder tree needed to identify all descendant folder IDs for the target folder
- deletes test cases that belong to any folder in that subtree before deleting folders
- deletes descendant folders before deleting the selected folder, or otherwise issues ordered deletes that do not depend on implicit ORM cascade
- preserves cache invalidation and audit logging for the deleted root folder

This keeps the backend contract aligned with the requested behavior and avoids relying on database-level cascade assumptions that are not visible in the current service.

### 2. Add regression coverage for subtree delete behavior

Update backend tests so they verify:

- deleting a folder removes descendant folders too
- deleting a folder removes test cases under the full subtree
- cache invalidation and audit logging still occur

Primary target:

- `backend/src/folders/folders.service.spec.ts`

If existing test structure makes it clearer, add or adjust adjacent specs rather than creating redundant coverage.

### 3. Add `Delete` to the folder detail `Actions` menu

Update `frontend/src/components/folders/FolderDetail.tsx` to:

- add a `Delete` entry under the existing `Actions` submenu
- open a destructive confirmation dialog
- call `foldersApi.delete(projectId, folder.id)` on confirm
- keep the UI disabled/loading while deletion is in progress

### 4. Handle post-delete navigation from the folder detail page

Because the current page is displaying the folder being deleted, update the folder-detail flow so successful deletion redirects away from the deleted route.

Proposed behavior:

- if the folder has a parent, redirect to `/projects/${projectId}/folders/${parentId}`
- otherwise redirect to `/projects/${projectId}/test-cases`

Likely files:

- `frontend/src/components/folders/FolderDetail.tsx`
- `frontend/src/app/projects/[projectId]/folders/[folderId]/page.tsx`

### 5. Add frontend coverage for the new action

Add or update tests around the folder detail page/component to verify:

- the delete action is available in the `Actions` menu
- confirming delete calls `foldersApi.delete(...)`
- successful delete redirects to the expected destination

Likely files:

- `frontend/src/app/projects/[projectId]/folders/[folderId]/page.test.tsx`
- and/or a component-level test if that is the cleaner fit for current coverage

## Files Likely To Change

- `backend/src/folders/folders.service.ts`
- `backend/src/folders/folders.service.spec.ts`
- `frontend/src/components/folders/FolderDetail.tsx`
- `frontend/src/app/projects/[projectId]/folders/[folderId]/page.tsx`
- `frontend/src/app/projects/[projectId]/folders/[folderId]/page.test.tsx`

## Trade-offs / Notes

- The main backend decision is whether to use explicit repository deletes for descendant test cases and folders versus relying on ORM/entity cascade. The current service code does not make cascade behavior explicit, so the safer change is to make subtree cleanup intentional in the service.
- The folder detail page cannot remain on the deleted folder route after success, so redirect behavior is part of the feature rather than an optional polish item.
- There is unrelated untracked work in `telegram-bot/`; this plan does not touch it.

## Validation Plan

- Run targeted backend tests for `FoldersService`
- Run targeted frontend tests for the folder detail page/component
- If local test execution is blocked by the known Windows `spawn EPERM` issue, report that explicitly with the changed files still scoped to this feature
