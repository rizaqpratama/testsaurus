# Cucumber Import Hierarchy Design

Date: 2026-06-06
Status: Draft for review

## Summary

Extend the existing Cucumber Studio import flow so a user can:

- import an entire Cucumber folder tree in one job
- import selected scenarios while preserving their original Cucumber folder paths
- assign one test suite to the entire import job
- choose a destination base using an existing folder, a new folder, or root
- reuse existing Testsaurus folders when names match at the same hierarchy level

This remains a one-time import feature. It does not introduce repeatable sync or background synchronization.

## Goals

- Support full subtree import from Cucumber Studio into Testsaurus.
- Preserve hierarchical folder structure from Cucumber Studio under a chosen destination base.
- Apply one suite selection to all imported test cases in a job.
- Allow the user to import into an existing folder, a new folder, or a combination of both.
- Avoid duplicate Testsaurus folders when the same folder name already exists under the same parent.

## Non-Goals

- No continuous sync, scheduled sync, or webhook sync.
- No test case deduplication based on Cucumber IDs or names.
- No per-folder or per-scenario suite assignment.
- No separate dedicated feature area outside the current Cucumber import page.
- No automatic merge or update of previously imported test cases.

## User Decisions Captured

- Default destination behavior: mirror under a new parent folder.
- Suite assignment: one suite selection per import job.
- Sync model: one-time import only.
- Folder conflict handling: reuse existing folders if names match at the same level.
- Destination behavior: user can use an existing folder, a new folder, or both.

## Recommended Approach

Extend the current import page and current import endpoint rather than building a new wizard or a separate full-sync feature.

Reasons:

- It preserves the existing migration workflow and user entry point.
- It reuses the current Cucumber API integration and import service.
- It keeps scope bounded while supporting the requested hierarchy behavior.
- It avoids duplicate backend paths for selected-scenario import versus full-tree import.

## User Experience

The existing page at `frontend/src/app/projects/[projectId]/cucumber-import/page.tsx` remains the single entry point.

### Import Scope

Add an import scope selector with two modes:

- `Selected scenarios`
- `Whole folder tree`

`Selected scenarios` preserves the current scenario-browsing model while adding hierarchy-aware destination behavior.

`Whole folder tree` imports the chosen Cucumber subtree in one operation.

### Test Suite Selection

Add a required `Test suite` selector near the top of the import form.

- The selected suite applies to every imported test case in the job.
- Folder structure and suite assignment are independent concerns.

### Destination Section

Add a destination section with:

- `Parent folder` selector
  - root
  - any existing Testsaurus folder in the project
- `New folder name` input
  - optional
- read-only effective destination preview
  - `root`
  - `selected parent`
  - `selected parent / new folder`

This destination forms the import base. The mirrored Cucumber hierarchy is created beneath it.

### Effective Import Result

If the user selects:

- parent folder `Regression`
- new folder name `Imported from Cucumber`
- a Cucumber subtree `Checkout / Refunds`

then imported scenarios land under:

- `Regression / Imported from Cucumber / Checkout / Refunds`

If a selected scenario has no Cucumber folder, it lands directly in the destination base.

### Selected Scenario Import

For selected-scenario import:

- users continue browsing folders and selecting scenarios
- the import action recreates each selected scenario's source path beneath the destination base
- scenarios from different Cucumber folders can be imported in one job

### Whole Folder Tree Import

For whole-tree import:

- user chooses the source subtree in Cucumber Studio
- import recreates the full source subtree beneath the destination base
- every scenario encountered in that subtree is imported

## Backend Design

Keep the existing import endpoint and extend its payload and processing logic.

### DTO Changes

Extend `backend/src/cucumber-import/dto/cucumber-import-body.dto.ts` with fields equivalent to:

- `importMode`
  - `selected-scenarios`
  - `whole-folder-tree`
- `testSuiteId`
- `destinationParentFolderId`
  - nullable for root
- `destinationNewFolderName`
  - nullable
- `sourceFolderId`
  - required for whole-tree import
- `scenarioFolderPaths`
  - required for selected-scenario import
  - maps scenario IDs to source folder path segments or source folder IDs

The frontend may provide folder IDs and names rather than fully resolved paths if the backend is the canonical place for source path expansion.

### Import Service Responsibilities

Enhance `backend/src/cucumber-import/cucumber-import.service.ts` to:

1. validate suite and destination context within the target project
2. resolve or create the destination base
3. resolve each required source hierarchy path
4. reuse existing folders when they match by same parent and same normalized name
5. create only missing folders
6. import scenarios into the resolved leaf folder
7. assign the selected suite to every created test case

### Folder Resolution Algorithm

The folder resolution algorithm is:

1. start from destination base
2. for each path segment:
   - search for an existing Testsaurus folder with the same parent and same normalized name
   - if found, reuse it
   - otherwise create it
3. return the leaf folder

Folder matching rule:

- same project
- same parent folder ID, including `null` for root
- same normalized folder name

Normalization should be explicit and stable. At minimum:

- trim surrounding whitespace
- compare case-insensitively

If current folder creation rules already enforce a stricter uniqueness model, this feature should use that same rule instead of inventing a new one.

### Selected-Scenario Import Processing

For selected scenarios:

- group scenarios by resolved source folder path
- resolve each path once
- import all scenarios in that group into the resolved leaf folder

This avoids repeated folder lookup and creation work.

### Whole-Tree Import Processing

For whole-tree import:

- fetch the chosen source subtree
- traverse folders depth-first or breadth-first
- resolve each folder path relative to the destination base
- import scenarios found at each node

Traversal order is not user-visible, but result reporting should remain deterministic.

## Data Behavior

### Test Suites

Every imported test case receives the selected suite assignment.

This design assumes the current test-case creation flow can accept suite assignment directly or be extended to do so without creating a second post-import mutation pass.

### Cucumber Metadata

Continue storing Cucumber metadata on imported test cases as today, including:

- Cucumber Studio scenario ID
- Cucumber Studio project ID
- source folder metadata when available
- existing imported tag metadata behavior

This preserves traceability without turning the feature into a sync system.

### Deduplication

No scenario deduplication is introduced in this feature.

- importing the same Cucumber scenario twice creates two Testsaurus test cases
- folder reuse is enabled
- test case reuse is not

## Validation Rules

- `testSuiteId` is required.
- `importMode` is required.
- `destinationParentFolderId` must belong to the target project when present.
- `destinationNewFolderName` must pass existing folder naming validation when present.
- `sourceFolderId` is required for whole-tree import.
- selected-scenario import must include enough source folder data to reconstruct hierarchy.
- imported entities must be validated against the selected Cucumber project ID.

## Error Handling

Return a structured import result with counts and branch-level failures.

Result should include at least:

- `foldersCreated`
- `foldersReused`
- `testCasesImported`
- `failures`

Each failure entry should identify enough context to debug the problem, such as:

- source scenario ID
- source folder path
- failing destination segment
- error message

Preferred behavior:

- continue processing independent branches when safe
- report partial success clearly

If the current import contract is strictly all-or-nothing, the implementation plan should decide whether to preserve that contract or migrate to partial-success reporting. The preferred direction for this feature is partial-success reporting because folder trees are multi-branch imports.

## Frontend Changes

Primary file:

- `frontend/src/app/projects/[projectId]/cucumber-import/page.tsx`

Supporting API layer:

- `frontend/src/lib/api/cucumber-import.ts`
- `frontend/src/lib/api/test-suites.ts`

Expected UI changes:

- add import scope selector
- load test suites for the project
- add required suite dropdown
- add destination parent folder picker
- add optional new folder name input
- display destination preview
- include hierarchy-aware payload when importing selected scenarios
- include subtree payload when importing whole-folder imports

If the existing page becomes too dense, extract focused subcomponents for:

- suite selection
- destination configuration
- source hierarchy summary

The page should still remain a single workflow, not a separate feature area.

## Testing Strategy

### Backend

Add service tests for:

- destination base creation using only new folder name
- destination under existing parent folder
- reuse of existing same-name folder under same parent
- creation of missing nested segments
- grouping of selected scenarios by path
- whole-tree import into nested destination
- suite assignment for all imported test cases
- handling of scenarios with no source folder
- partial failure reporting

### Frontend

Add tests for:

- switching between import modes
- requiring suite selection
- destination field interactions
- payload generation for selected-scenario import
- payload generation for whole-tree import
- destination preview rendering

## Risks and Open Constraints

- Current test-case creation APIs may not yet expose suite assignment during import. If not, extend the shared creation path rather than patching suite assignment ad hoc after the fact.
- Current Cucumber scenario payloads may not include enough source path detail for selected scenarios. If not, add path reconstruction in backend from folder IDs rather than duplicating path logic in the frontend.
- Existing import result shape may need to change to support folder creation and reuse counts.
- The current page may need UI decomposition if the form becomes hard to scan.

## Implementation Boundaries

This spec is intentionally limited to one-time hierarchy-preserving import.

Future work, if needed, can build on the stored Cucumber metadata for:

- repeatable re-import
- imported test case conflict detection
- explicit re-sync workflows

Those are not part of this implementation.

## Recommendation

Implement this as an extension of the current Cucumber import flow with a single backend import endpoint and a single frontend page.

The core behavior is:

- choose import scope
- choose one suite
- choose destination base
- mirror Cucumber hierarchy beneath that base
- reuse matching folders
- import scenarios as new test cases

That satisfies the requested feature set without expanding into sync infrastructure or deduplication logic.
