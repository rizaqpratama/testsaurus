# Implementation Plan

RequestFeedback = true

## Issue Summary
Activating a prompt version from `/admin/prompts` triggers a transaction rollback in `PromptTemplatesService.activateVersion`.

## Likely Root Cause
`em.update(PromptVersion, {}, { isActive: false })` uses an empty criteria object. In current TypeORM behavior this can raise an error (empty criteria not allowed), so the transaction rolls back before the target version is activated.

## Proposed Changes
1. Update activation logic to deactivate all rows using a query builder update (safe full-table update) inside the transaction instead of repository `update` with empty criteria.
2. Keep target activation as scoped update by `id`.
3. Add/adjust unit test assertions for `activateVersion` to verify both updates are called as intended and prevent regressions.

## Files To Modify
- `backend/src/prompt-templates/prompt-templates.service.ts`
- `backend/src/prompt-templates/prompt-templates.service.spec.ts`
- `task.md` (progress tracking after approval)

## Validation Plan
- Run backend unit test file for prompt templates service.
- Optionally run a focused backend dev check for prompt activation endpoint behavior.

## Trade-offs
- Query-builder full-table update is explicit and compatible, but still updates all rows each activation (acceptable for this small admin-managed table).
