# Issue #157: accurate folder selection indicators before expansion

Issue: https://github.com/rizaqpratama/testsaurus/issues/157

Investigated baseline: `dev` at `9614f27`.

## Outcome

After Edit settings finishes loading, collapsed folders must show correct selected-case counts and checked or indeterminate states. Expanding, fetching, or collapsing a folder must not change those indicators unless the underlying data or selection changes.

The selection IDs remain authoritative. A selected Scenario Outline counts as one selected test case in the folder counter; its Examples-row selection keeps its existing behavior.

## Confirmed cause

`AutomationConfigurationPanel` fetches the configured case details, but passes only selected IDs and folder totals to `TestCaseSelectionExplorer`. `TestCaseSelectionTree` has a separate `useFolderTestCases` cache that starts empty. Its folder indicators use `row.caseIds`, which contains only cases supplied to the row builder from that cache. Loading the leaf populates those IDs and makes the indicators change without a selection change.

Two temporary component reproductions exercised the actual tree and loading hook, with full and partial selection inside three nested folders. Both confirmed the bug. Existing tree tests preload the cache and miss the initial state.

## Design

### 1. Pass known case membership separately from folder contents

Add an optional `knownTestCases` prop to `TestCaseSelectionExplorer` and `TestCaseSelectionTree`, typed as `Array<Pick<TestCase, 'id' | 'folderId'>>`.

- `AutomationConfigurationPanel` passes its existing `testCases` state after options load.
- `TestRunForm` passes its retained `testCases` state so selection indicators also survive wizard step remounts.
- Other callers retain the optional default and existing behavior.

This prop provides case-to-folder membership for selection accounting. It does not mean a folder has been completely fetched. Do not insert it into `useFolderTestCases.loadedTests` or use it to bypass folder fetching.

### 2. Calculate folder selection independently of rendered rows

In `TestCaseSelectionTree`, derive selected counts separately from the cases used to render the lazy tree.

Unfiltered mode:

- Build a deduplicated ID-to-folder map from known metadata and currently loaded cases; prefer current loaded metadata when both contain an ID.
- Retain only selected IDs within the supplied folder scope, excluding `excludedIds`.
- Count those selections per direct folder, then roll the counts up using the existing folder hierarchy/count helpers.
- Continue using the existing folder totals for the denominator.

Filtered mode:

- Derive both selected membership and visible totals from the current filtered results, respecting scope and exclusions.
- Known metadata must not add nonmatching cases to filtered counts or selection actions.

For each folder, use the derived selected count to render the numerator and checkbox state: checked when the positive expected total equals the selected count; indeterminate when the selected count is positive and below the expected total; unchecked when zero.

Keep `flattenTestCaseTreeRows` focused on rendering loaded or filtered cases. There is no need to change its shared `caseIds` contract for this fix.

### 3. Preserve lazy loading and selection safeguards

- Opening settings must not fetch every folder or all project cases.
- Expanding a folder continues to fetch its direct contents.
- Toggling an unfiltered folder still fetches every descendant and verifies completeness before changing selection.
- Fetch failures and incomplete results must continue to prevent partial folder selection.
- Keep visible-case select-all, sorting, filtering, and outline-row interactions unchanged.
- Keep `onLoadedCasesChange` reporting browsing/filter results. Do not echo incoming known metadata through it; this avoids a parent/tree update feedback loop.
- Scope this fix to selection accounting. Do not change existing exclusion denominator policy or add backend endpoints.

## Implementation sequence

1. Read `DESIGN.md` before editing frontend components and follow its existing UI conventions.
2. Add regression tests starting with an empty folder cache and known selected metadata. Verify that they fail against current behavior.
3. Add and forward the optional prop through explorer/tree and the two metadata-owning callers.
4. Implement separate selected-count derivation and update folder indicators.
5. Run focused tests and frontend typecheck; resolve failures attributable to this change.
6. Perform browser verification where an authenticated local or deployed test environment is available.
7. Run `graphify update .` after implementation and inspect the final diff.

## Regression coverage

`TestCaseSelectionTree.test.tsx`:

- Full selection and partial selection in collapsed, three-level nested folders, with an initially empty cache.
- Ancestor expansion before leaf loading; indicators remain correct throughout asynchronous loads.
- Leaf loading and recollapse do not change selected IDs or the displayed selection state.
- Selection prop changes immediately update counts, including deselecting the last selected case.
- Metadata arriving after mount updates indicators without expanding folders.
- Duplicate known/loaded records do not double count; out-of-scope and excluded metadata do not contribute.
- Applied filters use matching cases only; clearing the filter restores full-scope indicators.
- Known metadata does not cause eager folder fetching or mark a folder complete for selection.
- Existing failed/incomplete descendant selection safeguards still pass.

Include at least one component test using the real `useFolderTestCases` hook with mocked API responses to cover the actual empty-cache-to-loaded transition. Adjust the shared test helper so tests can explicitly start with an empty cache instead of always calling `setLoaded()`.

`TestCaseSelectionExplorer.test.tsx`:

- Verify forwarding of known metadata and retention of filter/scope behavior.

`AutomationConfigurationPanel.test.tsx`:

- Verify fetched configured case metadata reaches the explorer after loading, alongside the saved selected IDs.
- Verify no all-project case fetch is introduced and existing save payload tests pass.

`TestRunForm.test.tsx`:

- Verify retained metadata reaches the explorer after returning to the selection step.

Run the relevant tree, explorer, hook, automation-panel, form, and add-cases-modal tests, plus frontend typecheck. The add-cases flow validates compatibility with callers that omit the new prop.

## Acceptance criteria

- Existing full selection shows checked and `N/N` immediately after settings loading completes, without any folder expansion.
- Existing partial selection shows indeterminate and the correct `K/N`, including on ancestors.
- Browsing and filtering do not mutate selected IDs.
- Collapsed descendants need no content fetch for selection indicators.
- Whole-folder toggles retain their completeness safeguards.
- The automated creation wizard retains accurate indicators when revisiting selection.
- No backend, database, or saved configuration format changes are required.

## Separate follow-up

The Manage assignments report remains a separate investigation. Its checkboxes represent temporary action selections, cleared when opening, and its default filter hides assigned scenarios. This plan does not assume it shares issue #157's root cause.

## Implementation and verification

Implemented on `codex/fix-157-selection-indicators` with the optional membership prop and separate rolled-up selected counts described above.

- Added a dedicated integration test file using the real folder-loading hook and an initially empty cache; the existing preloaded unit-test fixture remains unchanged.
- Eight of the first nine integration cases failed against the original implementation. All ten integration cases pass after the fix, including a deferred leaf fetch.
- All 50 focused tests across the tree, explorer, hook, automation panel, creation form, and add-cases modal pass.
- Updated stale pagination expectations and the creation form's SelectGroup mock exposed by the baseline test run.
- Frontend typecheck passes after rebuilding the shared package and regenerating route types left over from the previous branch.
- The local frontend starts successfully. Its project route redirects to authentication; the authenticated browser flow has not been verified.
