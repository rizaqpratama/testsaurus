# Implementation Plan

RequestFeedback = true

## Goal
Add a “Delete backup” option so users can remove backup records (and underlying stored zip objects) from backup history.

## Root Cause
- Backup module currently supports list/create/download/restore, but no delete API or UI action exists.

## Proposed Fix
1. Backend:
   - Add `DELETE /projects/:projectId/backups/:backupId` in `ProjectBackupsController`.
   - Add `ProjectBackupsService.remove(projectId, backupId)`:
     - ensure backup exists for project
     - if `storageKey` exists, delete object from storage (best-effort, then proceed)
     - delete DB row
2. Frontend API:
   - Add `projectBackupsApi.remove(projectId, backupId)`.
3. Frontend UI:
   - Add per-row `Delete` button in backup history table.
   - Disable while deleting and refresh list on success.
   - Keep current `Download` action unchanged.
4. Keep authorization behavior unchanged (`SuperAdminGuard`).

## Files To Change
- `backend/src/project-backups/project-backups.controller.ts`
- `backend/src/project-backups/project-backups.service.ts`
- `frontend/src/lib/api/project-backups.ts`
- `frontend/src/components/projects/ProjectBackupSettings.tsx`

## Verification
1. `npm.cmd run build`
2. Create backup, then delete it from UI.
3. Confirm deleted backup disappears from list and download no longer works for deleted ID.
