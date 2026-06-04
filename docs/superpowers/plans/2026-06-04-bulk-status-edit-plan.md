# Bulk Test Case Status Edit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add "Status..." bulk action to test case selection bar in ProjectTree and FolderDetail views.

**Architecture:** Follows existing bulk action pattern (Priority, Coverage) — modal with Select dropdown, then API update per item with toast feedback.

**Tech Stack:** React, TypeScript, shadcn Select component, testCasesApi.update()

---

## File Map

### ProjectTree.tsx
- Modify: `frontend/src/components/test-cases/ProjectTree.tsx`
  - State: `statusPickerOpen`, `statusValue`, `statusSaving`
  - Button: "Status..." in selection bar (between Priority and Coverage)
  - Modal: status picker (similar to priority/coverage modals)
  - Handler: `handleBulkStatusUpdate`
  - Toast: success message on completion

### FolderDetail.tsx
- Modify: `frontend/src/components/folders/FolderDetail.tsx`
  - Same pattern as ProjectTree

---

## Task 1: ProjectTree.tsx — Add Status Bulk Edit

**File:** `frontend/src/components/test-cases/ProjectTree.tsx`

- [ ] **Step 1: Add STATUS_OPTIONS constant** (after PRIORITY_OPTIONS around line 27)

```typescript
const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', icon: Circle },
  { value: 'active', label: 'Active', icon: Circle },
  { value: 'deprecated', label: 'Deprecated', icon: Circle },
] as const;
```

- [ ] **Step 2: Add state variables** (after coverageSaving around line 850)

```typescript
const [statusPickerOpen, setStatusPickerOpen] = useState(false);
const [statusValue, setStatusValue] = useState('draft');
const [statusSaving, setStatusSaving] = useState(false);
```

- [ ] **Step 3: Add "Status..." button to selection bar** (around line 1036, between Priority and Coverage buttons)

```tsx
<Button
  size="xs"
  variant="outline"
  onClick={() => setStatusPickerOpen(true)}
  disabled={selectedTcItems.length === 0}
  title={selectedTcItems.length === 0 ? 'Select at least one test case' : undefined}
>
  <Circle className="size-3.5" />
  Status…
</Button>
```

- [ ] **Step 4: Add status picker Modal** (after coverage modal around line 1125)

```tsx
<Modal
  open={statusPickerOpen}
  onClose={() => setStatusPickerOpen(false)}
  title={`Set status for ${selectedTcItems.length} test case${selectedTcItems.length !== 1 ? 's' : ''}`}
  size="sm"
>
  <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Status</label>
      <Select value={statusValue} onValueChange={(value) => setStatusValue(value as any)}>
        <SelectTrigger className="h-9 w-full bg-[var(--background)]">
          <SelectValue>
            <span className="inline-flex items-center gap-2">
              <span
                className="size-3 rounded-full"
                style={{ backgroundColor: STATUS_COLORS[statusValue] }}
              />
              <span className="capitalize">{statusValue}</span>
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {STATUS_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <span className="inline-flex items-center gap-2">
                <span
                  className="size-3 rounded-full"
                  style={{ backgroundColor: STATUS_COLORS[option.value] }}
                />
                <span>{option.label}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>

    <div className="flex items-center justify-end gap-2">
      <Button variant="secondary" onClick={() => setStatusPickerOpen(false)} disabled={statusSaving}>
        Cancel
      </Button>
      <Button
        onClick={handleBulkStatusUpdate}
        disabled={statusSaving || selectedTcItems.length === 0}
      >
        {statusSaving ? 'Updating…' : 'Update Status'}
      </Button>
    </div>
  </div>
</Modal>
```

- [ ] **Step 5: Add handleBulkStatusUpdate function** (after handleBulkPriorityUpdate around line 907)

```typescript
const handleBulkStatusUpdate = useCallback(async () => {
  if (selectedTcItems.length === 0) return;

  setStatusSaving(true);
  try {
    await Promise.all(
      selectedTcItems.map((item) =>
        testCasesApi.update(item.id, { status: statusValue as 'draft' | 'active' | 'deprecated' })
      )
    );
    toast.success(`Updated ${selectedTcItems.length} test case${selectedTcItems.length !== 1 ? 's' : ''} to ${statusValue}`);
    setStatusPickerOpen(false);
    setSelectedItems(new Map());
    onRefresh();
  } catch (error) {
    toast.error('Failed to update status');
  } finally {
    setStatusSaving(false);
  }
}, [statusValue, onRefresh, selectedTcItems]);
```

Note: `toast` is already imported in ProjectTree.tsx (used for other bulk operations).

---

## Task 2: FolderDetail.tsx — Add Status Bulk Edit

**File:** `frontend/src/components/folders/FolderDetail.tsx`

- [ ] **Step 1: Add state variables** (after prioritySaving around line 450)

```typescript
const [statusPickerOpen, setStatusPickerOpen] = useState(false);
const [statusValue, setStatusValue] = useState('draft');
const [statusSaving, setStatusSaving] = useState(false);
```

- [ ] **Step 2: Add "Status..." button to selection bar** (between Priority and Clear buttons around line 600)

```tsx
<Button
  size="xs"
  variant="outline"
  onClick={() => setStatusPickerOpen(true)}
>
  <Circle className="size-3.5" />
  Status…
</Button>
```

- [ ] **Step 3: Add handleBulkStatusUpdate function** (after handleBulkPriorityUpdate)

```typescript
const handleBulkStatusUpdate = useCallback(async () => {
  if (selectedIds.size === 0) return;

  setStatusSaving(true);
  try {
    await Promise.all(
      [...selectedIds].map((id) =>
        testCasesApi.update(id, { status: statusValue as 'draft' | 'active' | 'deprecated' })
      )
    );
    toast.success(`Updated ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''} to ${statusValue}`);
    setStatusPickerOpen(false);
    clearSelected();
    router.refresh();
  } catch (error) {
    toast.error('Failed to update status');
  } finally {
    setStatusSaving(false);
  }
}, [statusValue, selectedIds, clearSelected, router]);
```

- [ ] **Step 4: Add status picker Modal** (after priority modal around line 691)

```tsx
<Modal
  open={statusPickerOpen}
  onClose={() => setStatusPickerOpen(false)}
  title={`Set status for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
  size="sm"
>
  <div className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Status</label>
      <Select value={statusValue} onValueChange={(value) => setStatusValue(value as any)}>
        <SelectTrigger className="h-9 w-full bg-[var(--background)]">
          <SelectValue>
            <span className="inline-flex items-center gap-2">
              <span
                className="size-3 rounded-full"
                style={{ backgroundColor: STATUS_COLORS[statusValue] }}
              />
              <span className="capitalize">{statusValue}</span>
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {[
            { value: 'draft', label: 'Draft' },
            { value: 'active', label: 'Active' },
            { value: 'deprecated', label: 'Deprecated' },
          ].map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <span className="inline-flex items-center gap-2">
                <span
                  className="size-3 rounded-full"
                  style={{ backgroundColor: STATUS_COLORS[option.value] }}
                />
                <span>{option.label}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>

    <div className="flex items-center justify-end gap-2">
      <Button variant="secondary" onClick={() => setStatusPickerOpen(false)} disabled={statusSaving}>
        Cancel
      </Button>
      <Button onClick={handleBulkStatusUpdate} disabled={statusSaving || selectedIds.size === 0}>
        {statusSaving ? 'Updating…' : 'Update Status'}
      </Button>
    </div>
  </div>
</Modal>
```

- [ ] **Step 5: Add Circle import** (check if already imported, add if missing)

Check imports around line 8. Circle is from lucide-react.

---

## Verification

After both tasks:
1. Run `npm run typecheck` to verify TypeScript
2. Verify "Status..." button appears in selection bar in both views
3. Test bulk status change works end-to-end

---

## Self-Review Checklist

- [ ] Spec coverage: All three statuses (draft, active, deprecated) implemented
- [ ] No placeholders: All code shown explicitly
- [ ] Type consistency: statusValue typed as `'draft' | 'active' | 'deprecated'`
- [ ] Patterns match existing Priority/Coverage bulk actions exactly
- [ ] Toast messages follow existing format
- [ ] Selection cleared after bulk update (matching existing behavior)