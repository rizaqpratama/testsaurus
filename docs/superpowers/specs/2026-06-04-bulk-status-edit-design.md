# Bulk Test Case Status Edit — Design

**Date:** 2026-06-04
**Feature:** Add bulk status edit to test case list and folder details view

## Overview

Add "Status..." bulk action to the existing selection bar in both ProjectTree.tsx and FolderDetail.tsx. Users can select multiple test cases and change their status (draft, active, deprecated) in one operation.

## UI Location

Sticky selection bar at bottom of test case list — same pattern as existing Priority/Move/Delete actions.

## Implementation

### Files to modify

1. **frontend/src/components/test-cases/ProjectTree.tsx**
   - Add "Status..." button to selection bar
   - Add Select dropdown for status options
   - Wire up API call to update status

2. **frontend/src/components/folders/FolderDetail.tsx**
   - Same changes as above

### Component Pattern

```tsx
<Button size="xs" variant="outline" onClick={() => setStatusPickerOpen(true)}>
  Status...
</Button>
```

### Status Dropdown Options

| Label | Badge color | API value |
|-------|-------------|-----------|
| Draft | gray | `draft` |
| Active | green | `active` |
| Deprecated | red | `deprecated` |

### Behavior

- Clicking a status option immediately applies the change (no confirmation modal)
- Shows success toast: "Updated N test cases to {status}"
- API: `testCasesApi.update(id, { status: 'active' })` called per selected test case
- Selection is cleared after bulk action completes

### API

Uses existing `testCasesApi.update(id, { status })` endpoint — no backend changes needed.

## Self-Review

- Placeholder scan: None — all values specified
- Internal consistency: Status values match existing test case schema
- Scope: Focused on bulk status edit only
- Ambiguity: None — clear behavior matching existing bulk actions