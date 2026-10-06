# Issue #130: Use the Test Case Explorer Selector in Test Runs

## Goal

Replace the standalone test-run `TestCaseSelector` with a selection-only version
of the test case explorer. Use the same explorer interaction model when:

- creating a manual test run;
- creating an automated test run;
- adding test cases to an existing manual test run; and
- editing the test-case scope for an automated run's next execution.

The result must share the explorer's folder hierarchy, lazy loading, search and
filter controls, sorting, folder-level selection, row metadata, and partial
selection states without exposing explorer-only mutations such as drag/drop,
move, delete, import, or bulk field editing.

## Current behavior and constraints

- `TestRunForm` supplies the current selector for both manual and automated run
  creation. Automated creation additionally supports selecting individual
  Scenario Outline example rows.
- `AddTestCasesModal` is the manual-run edit entry point. It excludes cases
  already present in the selected execution and submits only newly selected
  IDs. Existing per-row removal remains in `TestRunDetail`.
- `AutomationConfigurationPanel` edits the complete case and outline-row scope
  for the next automated execution. It does not rewrite execution history.
- `ProjectTree` is currently an explorer plus an editor: selection state,
  filtering, sorting, lazy folder loading, drag/drop, import, navigation, and
  bulk mutation are coupled in one component. Embedding it directly would expose
  unsafe and irrelevant actions in a test-run form.
- A folder selection must include cases in unloaded descendant folders. Search
  results must select only the filtered cases the user can see.
- Test-run creation is scoped to the chosen test suite. Search may remain
  project-wide internally, but only cases belonging to the selected suite may
  be rendered or selected.
- Automated Scenario Outline row membership is an existing contract and must
  survive the visual replacement.
- Use `DESIGN.md` tokens: no raw Tailwind colors, `font-bold`, or new `dark:`
  variants. Keep page containers at `max-w-6xl`.

## Component boundary

Create a reusable selection-only explorer component under
`frontend/src/components/test-cases/`, for example
`TestCaseSelectionExplorer.tsx`. It should own the reusable explorer state and
rendering needed by test runs:

```ts
interface TestCaseSelectionExplorerProps {
  projectId: number;
  folders: Folder[]; // hierarchical roots, already limited to the allowed suite
  counts: Record<number, number>;
  selectedIds: number[];
  onSelectedIdsChange: (ids: number[]) => void;
  excludedIds?: number[];
  outlineSelections?: Record<number, number[]>;
  onOutlineSelectionsChange?: (value: Record<number, number[]>) => void;
  showOutlineRows?: boolean;
}
```

The exact name and props can change during implementation, but the ownership
rules are locked:

- the parent owns the committed selection so forms can validate, reset, compare
  drafts, and submit it;
- the component owns applied filter, sort, expansion, lazy-load, and partial
  folder UI state;
- excluded IDs are never selectable and do not make a folder appear fully
  selected;
- selecting a folder loads missing descendants before emitting the complete
  allowed test-case ID set;
- while a filter is applied, folder selection affects only matching rendered
  cases;
- removing a test case also removes its outline-row draft; selecting an outline
  parent with no explicit row subset means all compiled rows, matching current
  behavior;
- explorer mutation and navigation controls are not rendered in selection mode.

Extract shared presentation/helpers from `ProjectTree` rather than duplicating
its rows and selection algorithms. `ProjectTree` should compose the shared tree
surface with its existing management capabilities, while the new component
composes it with selection-only capabilities. Keep data hooks such as
`useFolderTestCases`, `useTestCaseFilter`, and `TestCaseSortControl` shared.

## Implementation plan

1. **Separate explorer display from explorer management.**
   Extract the folder/test-case row surface and pure tree-selection helpers from
   `ProjectTree.tsx`. Add explicit capabilities or callbacks for selection,
   lazy loading, split-view navigation, drag/drop, import, and row actions so a
   consumer cannot accidentally enable mutations merely by omitting a handler.
   Retain the current explorer behavior and appearance in the test-case page.

2. **Build the controlled selection explorer.**
   Compose the extracted surface with `useFolderTestCases`,
   `useTestCaseFilter`, and `TestCaseSortControl`. Reuse the explorer's folder
   tick/partial state and fetch-on-folder-select behavior. Add controlled initial
   selection, deselection, excluded IDs, select-all-shown, clear selection,
   loading/error/empty states, and a compact selection summary suitable for
   forms and dialogs. Do not render `BulkActionBar`; its field mutations are not
   test-run operations.

3. **Preserve automated outline selection.**
   Add an optional nested Scenario Outline row section to the shared test-case
   row. Reuse `compileScenarioOutline` and the existing selector semantics:
   selecting a case selects all rows by default, row subsets remain controlled,
   and the parent checkbox reflects full/partial/no row membership. Hide nested
   rows for manual flows and manual add-membership editing.

4. **Adopt the selector in run creation.**
   Update the new-run page to load the hierarchical folder tree and direct case
   counts required by the explorer instead of eagerly loading every project case
   solely for display. Update `TestRunForm` to pass `projectId`, suite-scoped
   folder roots/counts, and controlled selection state. Preserve suite-change
   cleanup, explicit/full scope, validation, executable-scenario totals, and the
   two-step automated flow. For a full-suite submission, resolve the complete
   suite membership through a deliberate API load rather than assuming lazily
   rendered rows are exhaustive.

5. **Adopt the selector for manual-run editing.**
   Replace `TestCaseSelector` in `AddTestCasesModal`. Load folder roots and
   counts for the chosen suite, pass the current execution's case IDs as
   exclusions, and submit only the new selected IDs through the existing
   `addItems` API. Preserve suite switching, duplicate prevention, loading
   feedback, confirmation count, and the existing automated-run rejection.
   Keep removal and its confirmation in `TestRunDetail`; this issue changes the
   selection component, not the manual membership API.

6. **Adopt the selector for automated-run editing.**
   Replace `TestCaseSelector` in `AutomationConfigurationPanel` with the same
   selection explorer, initialized from the saved configuration. Keep the suite
   fixed, retain row-level outline membership, dirty comparison, optimistic
   version conflict handling, validation, and the guarantee that only the next
   execution configuration changes.

7. **Remove the legacy selector after all consumers migrate.**
   Delete `TestCaseSelector.tsx` and its dedicated tests once no imports remain.
   Move still-valid behavioral cases into the shared explorer selector tests.
   Avoid retaining two selection implementations or compatibility wrappers.

## Primary files

- `frontend/src/components/test-cases/ProjectTree.tsx`
- new shared tree-surface/helper files under
  `frontend/src/components/test-cases/`
- new `frontend/src/components/test-cases/TestCaseSelectionExplorer.tsx`
- `frontend/src/components/test-cases/hooks/useFolderTestCases.ts` if controlled
  preselection or exclusion support requires hook changes
- `frontend/src/components/test-runs/TestRunForm.tsx`
- `frontend/src/components/test-runs/AddTestCasesModal.tsx`
- `frontend/src/components/test-runs/AutomationConfigurationPanel.tsx`
- `frontend/src/app/projects/[projectId]/test-runs/new/page.tsx`
- corresponding component/page tests
- remove `frontend/src/components/test-runs/TestCaseSelector.tsx` and
  `TestCaseSelector.test.tsx`

No backend entity, migration, or test-run endpoint change is expected. If lazy
full-suite resolution cannot be expressed safely with existing paginated APIs,
prefer a small frontend API helper that exhausts the existing endpoint before
proposing a new backend contract.

## Test matrix

### Shared selection explorer

- Renders the same folder hierarchy, test-case metadata, filter controls, and
  sort control as the test-case explorer.
- Expanding a folder lazily fetches its cases and reports fetch failures with a
  retry path.
- Selecting an unloaded folder fetches all descendant folders before emitting
  IDs; a partial fetch failure never reports the branch as fully selected.
- Selecting/deselecting a case updates ancestor full/partial states.
- Applied filtering limits folder and select-all behavior to rendered matches;
  clearing the filter restores the lazy tree without corrupting selection.
- Excluded cases cannot be selected individually, through a folder, or through
  select all; counts and partial states remain accurate.
- Controlled preselected IDs appear selected after their folders load and are
  not lost across filtering or sorting.
- Selection mode exposes no drag/drop, import, move, delete, bulk field update,
  or unintended navigation action.

### Scenario Outline behavior

- Automated create/edit expands an outline into example rows.
- Selecting the parent defaults to all rows; selecting a subset emits stable row
  indexes and a partial parent state.
- Deselecting the parent/case clears stale row selections.
- Manual create/edit does not show outline-row controls.
- Executable-scenario counts and submitted `outlineSelections` match the chosen
  rows.

### Consumers

- Manual creation submits exactly the selected test-case IDs.
- Automated creation supports explicit selection and unchanged full-suite
  scope, including a suite larger than one API page.
- Changing suites clears disallowed case IDs and outline selections.
- Manual add modal excludes current execution membership and adds only newly
  selected cases.
- Automated next-execution edit initializes from saved membership, detects
  add/remove/row changes as dirty, and sends the complete new configuration.
- Cancel/reopen resets drafts from current saved state in both edit dialogs.
- Validation still prevents empty explicit selections and preserves useful
  loading/error messages.
- The ordinary test-case explorer retains selection, bulk actions, drag/drop,
  filtering, sorting, import, and split-view behavior.

## Verification

Run focused component tests while extracting the shared surface, followed by the
frontend and repository checks:

```bash
npm run test:frontend -- --run frontend/src/components/test-cases/ProjectTree.test.tsx
npm run test:frontend -- --run frontend/src/components/test-cases/TestCaseSelectionExplorer.test.tsx
npm run test:frontend -- --run frontend/src/components/test-runs/TestRunForm.test.tsx
npm run test:frontend -- --run frontend/src/components/test-runs/AddTestCasesModal.test.tsx
npm run test:frontend -- --run frontend/src/components/test-runs/AutomationConfigurationPanel.test.tsx
npm run test:frontend
npm run typecheck
npm run build:frontend
git diff --check
graphify update .
```

If the root test script does not forward Vitest paths in that form, run the
equivalent focused commands from `frontend/`.

## Definition of done

- All manual and automated create/edit selection entry points use one explorer-
  based selection component.
- Test-run forms have explorer-equivalent search, filter, sort, hierarchy,
  metadata, lazy loading, and folder selection without explorer mutation tools.
- Automated Scenario Outline row selection and executable counts are preserved.
- Manual existing-membership exclusion and automated next-execution history
  boundaries are preserved.
- Large suites are complete and are never silently truncated by lazy or
  paginated loading.
- The legacy `TestCaseSelector` no longer exists and the full test matrix passes.
