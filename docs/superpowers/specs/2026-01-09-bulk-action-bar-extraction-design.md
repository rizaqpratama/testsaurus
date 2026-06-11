# Bulk Action Bar Extraction — Design Spec

**Date:** 2026-01-09  
**Status:** Approved for implementation

## Problem

The folder view (`FolderDetail.tsx`) has a limited bulk action bar with only 3 actions:
- Priority
- Status  
- Clear

The test case list (`ProjectTree.tsx`) has a full-featured bulk action bar with 6 actions:
- Move to…
- Priority
- Coverage
- Status
- Delete
- Clear

This creates an inconsistent UX and requires duplicating ~300 lines of code if we want to add the missing actions to the folder view.

## Solution

Extract the bulk action bar into a shared `BulkActionBar` component that both views can use.

### Component: `BulkActionBar`

**Location:** `frontend/src/components/test-cases/BulkActionBar.tsx`

**Props:**
```tsx
interface BulkActionBarProps {
  selectedIds: Set<number>;        // test case IDs to operate on
  onClear: () => void;             // called after each action + clear button
  onRefresh: () => void;           // called after each successful action
  projectId: number;
  excludeFolderId?: number;        // for Move modal — prevent moving into same folder
  successMessage?: string | null;  // external success flash (e.g. from FolderDetail's status update)
}
```

**Renders:**
1. Sticky bottom bar with:
   - Selected count label (with optional success flash)
   - Move to… button
   - Priority… button
   - Coverage… button
   - Status… button
   - Delete button
   - Clear link

2. Five modals:
   - Move (FolderPicker)
   - Priority (Select)
   - Coverage (Select)
   - Status (Select)
   - Delete (ConfirmDialog)

**Internal state:**
- Modal open/close states (5 modals)
- Loading states for each action
- Selected values for Priority/Coverage/Status pickers
- Success flash state (2-second timeout)

**API calls:**
- `testCasesApi.update(id, { priority })` — for each selected ID
- `testCasesApi.update(id, { automationTestCoverage })` — for each selected ID
- `testCasesApi.update(id, { status })` — for each selected ID
- `testCasesApi.update(id, { folderId })` — for each selected ID (Move)
- `testCasesApi.delete(id)` — for each selected ID (Delete)

## Consumer Changes

### FolderDetail.tsx

**Remove:**
- ~150 lines of inline bulk action state, handlers, and modals (lines 261-323, 617-784)
- Keep checkbox selection UI and `selectedIds` state

**Add:**
```tsx
<BulkActionBar
  selectedIds={selectedIds}
  onClear={() => setSelectedIds(new Set())}
  onRefresh={router.refresh}
  projectId={projectId}
/>
```

### ProjectTree.tsx

**Challenge:** ProjectTree's selection is `Map<string, SelectionInfo>` (mixed folders + test cases), but `BulkActionBar` operates on test case IDs only (`Set<number>`).

**Solution:**
1. Derive `tcIds = new Set(selectedTcItems.map(i => i.id))` from the mixed selection
2. Pass `tcIds` to `BulkActionBar`
3. Keep ProjectTree's own Move/Delete logic for the full mixed selection (folders + tcs)
4. Show `BulkActionBar` when `selectedTcItems.length > 0`
5. Show a simpler bar (or nothing) when only folders are selected

**Remove:**
- Inline Priority/Coverage/Status/Delete modals (~200 lines)
- Keep Move modal (handles mixed selection)

**Add:**
```tsx
{selectedTcItems.length > 0 && (
  <BulkActionBar
    selectedIds={new Set(selectedTcItems.map(i => i.id))}
    onClear={() => setSelectedItems(new Map())}
    onRefresh={onRefresh}
    projectId={projectId}
  />
)}
```

## Edge Cases

### ProjectTree mixed selection
- When user selects both folders and test cases, only test case actions (Priority/Coverage/Status/Delete) are available in `BulkActionBar`
- Move action remains in ProjectTree's own bar (handles mixed selection)
- `BulkActionBar` buttons are disabled when `selectedIds.size === 0` (already handled by internal logic)

### FolderDetail success flash
- FolderDetail currently has its own `statusUpdateSuccess` state for the "Updated!" flash
- `BulkActionBar` manages its own success flash internally
- FolderDetail can pass `successMessage` prop if it needs to show external success messages (optional, not required for initial implementation)

### Move modal folder exclusion
- FolderDetail passes `excludeFolderId={folder.id}` to prevent moving test cases into the same folder
- ProjectTree doesn't need this (its Move modal has its own logic)

## Testing

**Manual testing checklist:**
- [ ] Folder view: Select test cases → verify all 6 actions appear
- [ ] Folder view: Click Priority → verify modal opens, updates priority, clears selection
- [ ] Folder view: Click Coverage → verify modal opens, updates coverage, clears selection
- [ ] Folder view: Click Status → verify modal opens, updates status, clears selection
- [ ] Folder view: Click Move → verify modal opens, moves test cases, clears selection
- [ ] Folder view: Click Delete → verify confirm dialog, deletes test cases, clears selection
- [ ] ProjectTree: Select test cases → verify BulkActionBar appears with all actions
- [ ] ProjectTree: Select folders only → verify BulkActionBar doesn't appear (or shows limited actions)
- [ ] ProjectTree: Select mixed folders + test cases → verify BulkActionBar appears for test cases, ProjectTree's own Move bar appears for mixed selection
- [ ] Verify sticky positioning works on scroll
- [ ] Verify success flash appears for 2 seconds after each action

## Future Considerations

- If more views need bulk actions (e.g., test run detail), they can reuse `BulkActionBar`
- If new actions are added (e.g., "Add tags", "Remove tags"), they can be added to `BulkActionBar` once and propagate to all consumers
- Consider extracting the modal logic into a `useBulkActions` hook if the component grows too large
