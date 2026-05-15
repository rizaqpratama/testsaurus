# Implementation Plan

RequestFeedback: true

## Objective
Add meaningful unit test coverage in `frontend/src/components/projects` by testing `ProjectForm` and core `ProjectGeneralSettings` behaviors.

## Findings
- `ProjectForm.tsx` has straightforward form logic with deterministic API branches and validation.
- `ProjectGeneralSettings.tsx` contains high-value flows: load, save validation/normalization, delete confirmation guard, and delete side effects.
- Existing test setup supports mocking `next/navigation`, API clients, and store selectors.
- `ConfirmDialog` uses `data-testid` hooks, which makes delete-confirm assertions stable.

## Execution Plan
1. Add `frontend/src/components/projects/ProjectForm.test.tsx` covering:
1. required name validation blocks submit
2. create flow (`projectsApi.create`) payload includes `tcPrefix` and selected color
3. update flow (`projectsApi.update`) for existing project
4. API failure renders error
5. cancel calls `onCancel`
2. Add `frontend/src/components/projects/ProjectGeneralSettings.test.tsx` covering:
1. initial loading then project data render via `projectsApi.get`
2. save validation for empty name
3. save with normalized `tcPrefix` and success message
4. delete guard requires exact project name
5. successful delete triggers `projectsApi.delete`, `setActiveProject(null)`, `refreshProjects`, `router.push('/projects')`, and `router.refresh()`
3. Run targeted frontend tests for both files.

## Scope
- Add: `frontend/src/components/projects/ProjectForm.test.tsx`
- Add: `frontend/src/components/projects/ProjectGeneralSettings.test.tsx`
- No production component changes planned.

## Validation
- Command: `npm.cmd run test --workspace=frontend -- ProjectForm.test.tsx ProjectGeneralSettings.test.tsx`
- Success criteria:
1. Both new test files pass.
2. Assertions cover key validation, API branching, normalization, and delete flow side effects.

## Trade-offs
- This pass intentionally skips deeply nested settings components (`ProjectMembersSettings`, `ProjectScheduleSettings`, `ProjectPlansAndWorkflowsSettings`) to keep runtime and brittleness low while covering critical user flows first.
