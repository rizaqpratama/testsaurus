# Bulk Priority Update — Test Case List

**Date:** 2026-06-04
**Status:** Draft (awaiting user review)
**Scope:** Frontend only

## Goal

Allow users to set the priority of multiple test cases at once from the test case list views. The feature mirrors the existing **Coverage…** bulk action (which itself sets `automationTestCoverage` for selected test cases), so the implementation is consistent and small.

## Affected views

1. **ProjectTree** — the main test case list at `/projects/[projectId]/test-cases` (file: `frontend/src/components/test-cases/ProjectTree.tsx`). Already has row checkboxes, selection state, and a sticky bulk-action bar.
2. **FolderDetail** — the flat test-case list inside a folder at `/projects/[projectId]/folders/[folderId]` (file: `frontend/src/components/folders/FolderDetail.tsx`). Currently has no selection UI; we add it.

## Approach (chosen: A — mirror Coverage in both views)

For both views:
- Add per-row checkboxes (already present in ProjectTree; new in FolderDetail)
- Add a sticky bulk-action bar (already present in ProjectTree; new in FolderDetail)
- Add a **Priority…** button on the bar that opens a modal
- Modal contains a priority `Select` + **Update Priority** button
- Clicking **Update Priority** loops `testCasesApi.update(id, { priority })` over the selected test case IDs, then clears selection, closes the modal, and refreshes the list

**No backend changes.** The existing `testCasesApi.update(id, { priority })` endpoint already supports the operation.

## Design — ProjectTree

File: `frontend/src/components/test-cases/ProjectTree.tsx`

### 1. Add `BULK_PRIORITY_OPTIONS` constant

Place it next to the existing `BULK_COVERAGE_OPTIONS` (line 85-91). Same shape as `PRIORITY_OPTIONS` in `frontend/src/components/test-cases/TestCaseForm.tsx:67-72` so labels and icons stay consistent with the per-row priority picker:

Extend the existing `lucide-react` import (line 6) to also pull in the priority icons:

```ts
import { ChevronLeft, FolderPlus, Sparkles, Circle, Bot, Wrench, Ban, HelpCircle, AlertTriangle, ArrowDown, ArrowUp, Minus } from 'lucide-react';
```

Then add the constant:

```ts
const BULK_PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', icon: ArrowDown },
  { value: 'medium', label: 'Medium', icon: Minus },
  { value: 'high', label: 'High', icon: ArrowUp },
  { value: 'critical', label: 'Critical', icon: AlertTriangle },
] as const;
```

### 2. Add priority-picker state

Place near the existing `coverage*` state (line 751-753):

```ts
const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
const [prioritySaving, setPrioritySaving] = useState(false);
const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
```

Add a derived value (near `selectedCoverageOption`, line 869):

```ts
const selectedPriorityOption = BULK_PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? BULK_PRIORITY_OPTIONS[1];
```

### 3. Add `handleBulkPriorityUpdate` callback

Place near `handleBulkCoverageUpdate` (line 871-884). Mirrors the same shape:

```ts
const handleBulkPriorityUpdate = useCallback(async () => {
  if (selectedTcItems.length === 0) return;
  setPrioritySaving(true);
  try {
    for (const item of selectedTcItems) {
      await testCasesApi.update(item.id, { priority: priorityValue });
    }
    setPriorityPickerOpen(false);
    setSelectedItems(new Map());
    onRefresh();
  } catch (err) {
    console.error('Bulk priority update failed:', err);
    setPriorityPickerOpen(false);
  } finally {
    setPrioritySaving(false);
  }
}, [priorityValue, onRefresh, selectedTcItems]);
```

### 4. Add **Priority…** button to the selection bar

In the sticky selection bar (line 988-1030), add a button **before** the Coverage button (Priority is a more common QA workflow than coverage):

```tsx
<Button
  size="xs"
  variant="outline"
  onClick={() => setPriorityPickerOpen(true)}
  disabled={selectedTcItems.length === 0}
  title={selectedTcItems.length === 0 ? 'Select at least one test case' : undefined}
>
  <AlertTriangle className="size-3.5" />
  Priority…
</Button>
```

The button sits between **Move to…** (line 993-1002) and **Coverage…** (line 1003-1011).

### 5. Add the priority-picker `<Modal>`

Place near the existing coverage modal (line 1056-1094). Identical shape, different field:

```tsx
<Modal
  open={priorityPickerOpen}
  onClose={() => setPriorityPickerOpen(false)}
  title={`Set priority for ${selectedTcItems.length} test case${selectedTcItems.length !== 1 ? 's' : ''}`}
  size="sm"
>
  <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Priority</label>
      <Select value={priorityValue} onValueChange={(value) => setPriorityValue(value as any)}>
        <SelectTrigger className="h-9 w-full bg-[var(--background)]">
          <SelectValue>
            <span className="inline-flex items-center gap-2">
              <selectedPriorityOption.icon className="size-4 text-[var(--muted-foreground)]" />
              <span>{selectedPriorityOption.label}</span>
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {BULK_PRIORITY_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <span className="inline-flex items-center gap-2">
                <option.icon className="size-4 text-[var(--muted-foreground)]" />
                <span>{option.label}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>

    <div className="flex items-center justify-end gap-2">
      <Button variant="secondary" onClick={() => setPriorityPickerOpen(false)} disabled={prioritySaving}>Cancel</Button>
      <Button onClick={handleBulkPriorityUpdate} disabled={prioritySaving || selectedTcItems.length === 0}>
        {prioritySaving ? 'Updating…' : 'Update Priority'}
      </Button>
    </div>
  </div>
</Modal>
```

## Design — FolderDetail

File: `frontend/src/components/folders/FolderDetail.tsx`

### 1. Add imports

- Extend the existing `lucide-react` import to include `AlertTriangle, ArrowDown, ArrowUp, Minus`.
- Add `Select, SelectContent, SelectItem, SelectTrigger, SelectValue` to the `@/components/ui/Select` import (currently FolderDetail does not import any `Select`).
- Add `import { cn } from '@/lib/cn';` (used by the checkbox class merge, mirroring ProjectTree's `ProjectTree.tsx:24`).
- `Modal` and `Button` are already imported.

### 2. Add selection state

At the top of the component (around line 244, near `importing`/`actionsOpen`):

```ts
const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
const [prioritySaving, setPrioritySaving] = useState(false);
const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
```

### 3. Add helpers

```ts
const toggleSelected = (id: number) => {
  setSelectedIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
};

const clearSelected = () => setSelectedIds(new Set());
```

### 4. Add `handleBulkPriorityUpdate` callback

Uses `router.refresh()` since `FolderDetail` has no `onRefresh` prop:

```ts
const handleBulkPriorityUpdate = async () => {
  if (selectedIds.size === 0) return;
  setPrioritySaving(true);
  try {
    for (const id of selectedIds) {
      await testCasesApi.update(id, { priority: priorityValue });
    }
    setPriorityPickerOpen(false);
    clearSelected();
    router.refresh();
  } catch (err) {
    console.error('Bulk priority update failed:', err);
    setPriorityPickerOpen(false);
  } finally {
    setPrioritySaving(false);
  }
};
```

### 5. Restructure the test-case row

The current row (line 491-516) is a single `<Link>`. Wrap it in a `div` so the checkbox click can `stopPropagation` without breaking navigation:

```tsx
<div className="flex items-center gap-3 px-4 py-2.5 bg-[var(--surface-100)] hover:bg-[var(--surface-300)] transition-colors group">
  {/* Checkbox */}
  <button
    type="button"
    title={selectedIds.has(tc.id) ? 'Deselect' : 'Select'}
    onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSelected(tc.id); }}
    className={cn(
      'shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors',
      selectedIds.has(tc.id)
        ? 'border-[var(--accent)] bg-[var(--accent)]'
        : 'border-[var(--border-medium)] bg-[var(--surface-100)] opacity-0 group-hover:opacity-100',
    )}
  >
    {selectedIds.has(tc.id) && (
      <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
      </svg>
    )}
  </button>

  <Link
    href={`/projects/${projectId}/test-cases/${tc.id}`}
    className="flex items-center gap-3 flex-1 min-w-0"
  >
    <span className="font-mono text-xs text-[var(--muted-foreground)] shrink-0 w-14">
      {tc.refId ?? `TC-${tc.id}`}
    </span>
    <span className="flex-1 text-sm text-[var(--foreground)] truncate">{tc.title}</span>
    {/* ... rest of the row content (tags, badges, date) — unchanged ... */}
  </Link>
</div>
```

**Note:** the outer container is now a `<div>`, not a `<Link>`, and the `<Link>` is on the text content only. The previous hover-background styling moves to the `<div>`.

### 6. Add the bulk-action bar

After the test cases list, before the existing import-complete Modal (around line 519). Shows only when at least one test case is selected:

```tsx
{selectedIds.size > 0 && (
  <div className="sticky bottom-0 z-20 flex items-center gap-3 px-3 py-2 bg-[var(--surface-300)]/85 backdrop-blur-sm border-t border-[var(--border-medium)] rounded-b-lg mt-1 shadow-[0_-8px_20px_rgba(0,0,0,0.08)]">
    <span className="text-sm font-medium text-[var(--accent)] flex-1">
      {selectedIds.size} test case{selectedIds.size !== 1 ? 's' : ''} selected
    </span>
    <Button
      size="xs"
      variant="outline"
      onClick={() => setPriorityPickerOpen(true)}
    >
      <AlertTriangle className="size-3.5" />
      Priority…
    </Button>
    <button
      type="button"
      onClick={clearSelected}
      className="text-xs text-[var(--accent)] hover:text-[var(--destructive)]"
    >
      Clear
    </button>
  </div>
)}
```

### 7. Add the priority-picker Modal

Place near the existing import-complete Modal (around line 521). Same shape as ProjectTree §5, but the count is `selectedIds.size` and the disabled check is `selectedIds.size === 0`.

## Data flow summary

```
User toggles row checkbox
    └─→ selectedItems / selectedIds updates locally
         └─→ Bulk-action bar appears
              └─→ User clicks "Priority…"
                   └─→ Modal opens with default 'medium'
                        └─→ User picks value + clicks "Update Priority"
                             └─→ For each selected test case:
                                  await testCasesApi.update(id, { priority })
                             └─→ On success: clear selection, close modal, refresh
```

## Error handling

- The bulk update is a sequential `for ... await` loop. **No per-item try/catch and no partial-success UI.** This matches the existing `handleBulkCoverageUpdate` exactly. If any single update fails, the modal closes and the user must re-select to retry. This is an intentional consistency decision — improving error handling would be out of scope for this feature.
- The "Update Priority" button is `disabled` while `prioritySaving`, preventing double-submit.
- A `try/catch` around the whole `handleBulkPriorityUpdate` logs the error and closes the modal cleanly.

## Selection safety

- **ProjectTree:** The Priority button is `disabled` when `selectedTcItems.length === 0` (i.e. only folders are selected), with a `title` attribute explaining why. Same pattern as the Coverage button.
- **FolderDetail:** The bulk-action bar only renders when `selectedIds.size > 0`, so the button is always actionable when visible.

## Files touched

- `frontend/src/components/test-cases/ProjectTree.tsx` (modify)
- `frontend/src/components/folders/FolderDetail.tsx` (modify)

No backend, no API client, no types, no shared components, no migrations, no docs-site changes.

## Out of scope

- Backend bulk-update endpoint (chose Approach A; per-row PATCH loop is the established pattern)
- Shared `BulkActionBar` component extraction (YAGNI for two call sites)
- Bulk delete on FolderDetail
- Single audit-log entry for bulk actions (per-row PATCH already produces one entry per item)
- Undo / rollback
- Bulk **Status** update (would benefit from a shared `BulkActionBar`; out of scope here)
