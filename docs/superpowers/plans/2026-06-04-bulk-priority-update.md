# Bulk Priority Update — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Priority…" bulk action to the test case list views (ProjectTree and FolderDetail) that lets users set the priority of multiple selected test cases at once.

**Architecture:** Mirror the existing "Coverage…" bulk action in ProjectTree — add per-row selection (already present in ProjectTree, new in FolderDetail), a Priority… button in the selection bar, and a Modal containing a `Select` for the new priority value. The bulk update iterates `testCasesApi.update(id, { priority })` per selected test case, identical to the existing coverage flow. No backend changes.

**Tech Stack:** Next.js 15 (App Router) + React + TypeScript, lucide-react, existing `Select`/`Modal`/`Button` UI components, `testCasesApi` client.

**Spec:** `docs/superpowers/specs/2026-06-04-bulk-priority-update-design.md`

**Testing note:** The frontend has no test infrastructure (`"test": "echo \"No tests yet\" && exit 0"`). Each task verifies via TypeScript type-check (`npx tsc --noEmit`), lint (`npm run lint --workspace=frontend`), and a manual visual check.

**Files touched:**
- `frontend/src/components/test-cases/ProjectTree.tsx` (modify)
- `frontend/src/components/folders/FolderDetail.tsx` (modify)

---

## Task 1: Add bulk priority update to ProjectTree

**Files:**
- Modify: `frontend/src/components/test-cases/ProjectTree.tsx`

- [ ] **Step 1: Extend the lucide-react import to add priority icons**

In `frontend/src/components/test-cases/ProjectTree.tsx:6`, change the existing `lucide-react` import from:

```ts
import { ChevronLeft, FolderPlus, Sparkles, Circle, Bot, Wrench, Ban, HelpCircle } from 'lucide-react';
```

to:

```ts
import { ChevronLeft, FolderPlus, Sparkles, Circle, Bot, Wrench, Ban, HelpCircle, AlertTriangle, ArrowDown, ArrowUp, Minus } from 'lucide-react';
```

- [ ] **Step 2: Add the `BULK_PRIORITY_OPTIONS` constant**

In `frontend/src/components/test-cases/ProjectTree.tsx`, immediately after the existing `BULK_COVERAGE_OPTIONS` block (line 85-91, ends with `] as const;`), add:

```ts
const BULK_PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', icon: ArrowDown },
  { value: 'medium', label: 'Medium', icon: Minus },
  { value: 'high', label: 'High', icon: ArrowUp },
  { value: 'critical', label: 'Critical', icon: AlertTriangle },
] as const;
```

- [ ] **Step 3: Add priority-picker state**

In `frontend/src/components/test-cases/ProjectTree.tsx`, immediately after the existing `coverageValue` state (line 753), add:

```ts
const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
const [prioritySaving, setPrioritySaving] = useState(false);
const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
```

- [ ] **Step 4: Add the `selectedPriorityOption` derived value**

In `frontend/src/components/test-cases/ProjectTree.tsx`, immediately after the existing `selectedCoverageOption` line (line 869), add:

```ts
const selectedPriorityOption = BULK_PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? BULK_PRIORITY_OPTIONS[1];
```

- [ ] **Step 5: Add the `handleBulkPriorityUpdate` callback**

In `frontend/src/components/test-cases/ProjectTree.tsx`, immediately after the closing `}, [coverageValue, onRefresh, selectedTcItems]);` of `handleBulkCoverageUpdate` (around line 884), add:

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

- [ ] **Step 6: Add the Priority… button to the selection bar**

In `frontend/src/components/test-cases/ProjectTree.tsx`, in the sticky selection bar (around line 988-1030), add a new button **immediately before** the existing Coverage… button (the one with `onClick={() => setCoveragePickerOpen(true)}`):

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

- [ ] **Step 7: Add the priority-picker Modal**

In `frontend/src/components/test-cases/ProjectTree.tsx`, immediately after the closing `</Modal>` of the existing coverage modal (around line 1094), add:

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

- [ ] **Step 8: Type-check the frontend**

Run from the repo root:

```bash
npx tsc --noEmit
```

Expected: no type errors. If errors mention `priorityValue` or `selectedPriorityOption`, double-check the state initializer and the derived-value lookup.

- [ ] **Step 9: Lint the frontend**

Run from the repo root:

```bash
npm run lint --workspace=frontend
```

Expected: no new lint errors. Address any unused-import warnings if they appear.

- [ ] **Step 10: Manual visual verification — happy path**

1. Start the dev stack: `npm run dev:backend` and `npm run dev:frontend` in two terminals.
2. Open `http://localhost:3000/projects/<projectId>/test-cases` in a browser.
3. Hover over a test case row → confirm the per-row checkbox appears on the left.
4. Tick 2-3 test case checkboxes → confirm the sticky selection bar slides in at the bottom with "N items selected" and the new **Priority…** button.
5. Click **Priority…** → confirm the modal opens titled "Set priority for N test case(s)" with the Priority select defaulted to Medium.
6. Pick "Critical" and click **Update Priority** → confirm the modal closes, selection clears, the list refreshes, and the affected rows now show the "critical" badge in the warm-priority color from the design system.
7. Verify the audit log (or backend response) shows individual `update` events for each test case.

- [ ] **Step 11: Manual visual verification — edge cases**

1. Select a folder checkbox (not a test case checkbox) → confirm the **Priority…** button is disabled with the tooltip "Select at least one test case". The Coverage… button should behave the same.
2. Open the modal, click Cancel → confirm selection is preserved and the modal closes without changes.
3. With the modal open, click outside it (on the backdrop) → confirm the modal closes and selection is preserved.
4. Open the modal, click Update Priority, then immediately click Update Priority again → confirm the second click is ignored (button is disabled while saving).

- [ ] **Step 12: Commit**

```bash
git add frontend/src/components/test-cases/ProjectTree.tsx
git commit -m "feat(test-cases): add bulk priority update to ProjectTree"
```

---

## Task 2: Add bulk priority update to FolderDetail

**Files:**
- Modify: `frontend/src/components/folders/FolderDetail.tsx`

- [ ] **Step 1: Extend the imports**

In `frontend/src/components/folders/FolderDetail.tsx`, make three changes:

**1a)** Change the `lucide-react` import (top of file). It currently has no `lucide-react` import at all — add one. The new line:

```ts
import { AlertTriangle, ArrowDown, ArrowUp, Minus } from 'lucide-react';
```

**1b)** Change the `@/components/ui/Select` import. The file currently does not import any `Select` components. Add:

```ts
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
```

**1c)** Add the `cn` helper import. The file currently does not import it. Add:

```ts
import { cn } from '@/lib/cn';
```

- [ ] **Step 2: Add the `BULK_PRIORITY_OPTIONS` constant**

In `frontend/src/components/folders/FolderDetail.tsx`, immediately after the existing `AUTOMATION_COVERAGE_COLORS` constant (around line 48), add:

```ts
const BULK_PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', icon: ArrowDown },
  { value: 'medium', label: 'Medium', icon: Minus },
  { value: 'high', label: 'High', icon: ArrowUp },
  { value: 'critical', label: 'Critical', icon: AlertTriangle },
] as const;
```

- [ ] **Step 3: Add selection and priority-picker state**

In `frontend/src/components/folders/FolderDetail.tsx`, inside the `FolderDetail` component, immediately after the existing `actors` state (around line 249), add:

```ts
const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
const [prioritySaving, setPrioritySaving] = useState(false);
const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');

const selectedPriorityOption = BULK_PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? BULK_PRIORITY_OPTIONS[1];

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

- [ ] **Step 4: Add the `handleBulkPriorityUpdate` callback**

In `frontend/src/components/folders/FolderDetail.tsx`, immediately after the `clearSelected` helper added in Step 3, add:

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

- [ ] **Step 5: Restructure the test-case row to include a checkbox**

In `frontend/src/components/folders/FolderDetail.tsx`, locate the test-case row that begins at `testCases.map((tc) => (` (around line 491) and ends with `))}` after the closing `</Link>` (around line 516). Replace the entire `<Link ...>...</Link>` row with the following `<div>...</div>` row (checkbox + inner link). The inner link content is unchanged; the new structure is:

```tsx
{testCases.map((tc) => (
  <div
    key={tc.id}
    className="flex items-center gap-3 px-4 py-2.5 bg-[var(--surface-100)] hover:bg-[var(--surface-300)] transition-colors group"
  >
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
      <div className="flex items-center gap-2 shrink-0">
        {tc.tags?.slice(0, 2).map((tag) => (
          <Badge key={tag.id} label={tag.name} color={tag.color} />
        ))}
        <Badge
          label={AUTOMATION_COVERAGE_LABELS[tc.automationTestCoverage] ?? 'Other'}
          color={AUTOMATION_COVERAGE_COLORS[tc.automationTestCoverage] ?? AUTOMATION_COVERAGE_COLORS.other}
        />
        <Badge label={tc.priority} color={PRIORITY_COLORS[tc.priority]} />
        <Badge label={tc.status} color={STATUS_COLORS[tc.status]} />
        <span className="text-xs text-[var(--muted-foreground)] w-20 text-right">
          {new Date(tc.updatedAt).toLocaleDateString()}
        </span>
      </div>
    </Link>
  </div>
))}
```

- [ ] **Step 6: Add the bulk-action bar**

In `frontend/src/components/folders/FolderDetail.tsx`, immediately after the closing `</div>` of the test-cases list container (around line 519, right before the existing `<Modal open={importDialogOpen ...>`), add:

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

- [ ] **Step 7: Add the priority-picker Modal**

In `frontend/src/components/folders/FolderDetail.tsx`, immediately after the closing `</Modal>` of the existing import-complete Modal (around the end of the file's JSX), add:

```tsx
<Modal
  open={priorityPickerOpen}
  onClose={() => setPriorityPickerOpen(false)}
  title={`Set priority for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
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
      <Button onClick={handleBulkPriorityUpdate} disabled={prioritySaving || selectedIds.size === 0}>
        {prioritySaving ? 'Updating…' : 'Update Priority'}
      </Button>
    </div>
  </div>
</Modal>
```

- [ ] **Step 8: Type-check the frontend**

Run from the repo root:

```bash
npx tsc --noEmit
```

Expected: no type errors. If `Button` or `Modal` props are flagged, confirm they accept the props used here (matching the ProjectTree usage in Task 1).

- [ ] **Step 9: Lint the frontend**

Run from the repo root:

```bash
npm run lint --workspace=frontend
```

Expected: no new lint errors. Address any unused-import warnings if they appear (e.g., if `useState` is no longer used in this file, leave it — the file uses it elsewhere).

- [ ] **Step 10: Manual visual verification — happy path**

1. Start the dev stack: `npm run dev:backend` and `npm run dev:frontend` in two terminals.
2. Open `http://localhost:3000/projects/<projectId>/folders/<folderId>` in a browser.
3. Confirm the test-case rows now have a checkbox column on the left, and the rest of the row content still navigates to the test case when clicked.
4. Tick 2-3 test case checkboxes → confirm the sticky selection bar slides in at the bottom with "N test cases selected" and the new **Priority…** button.
5. Click **Priority…** → confirm the modal opens titled "Set priority for N test case(s)" with the Priority select defaulted to Medium.
6. Pick "High" and click **Update Priority** → confirm the modal closes, selection clears, the list refreshes, and the affected rows now show the "high" badge in the accent-orange color.
7. Click Clear → confirm the bar disappears and no rows remain selected.

- [ ] **Step 11: Manual visual verification — edge cases**

1. With the modal open, click Cancel → confirm selection is preserved and the modal closes without changes.
2. With the modal open, click outside it (on the backdrop) → confirm the modal closes and selection is preserved.
3. Open the modal, click Update Priority, then immediately click Update Priority again → confirm the second click is ignored (button is disabled while saving).
4. Navigate to a folder with 0 test cases → confirm the empty-state message still renders correctly and no bulk-action bar appears.

- [ ] **Step 12: Commit**

```bash
git add frontend/src/components/folders/FolderDetail.tsx
git commit -m "feat(test-cases): add bulk priority update to FolderDetail"
```
