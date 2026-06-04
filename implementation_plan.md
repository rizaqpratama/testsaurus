# Frontend Typecheck Repair Plan

RequestFeedback: true

## Goal

Restore `npm run typecheck` by fixing the current frontend TypeScript errors without changing runtime behavior.

## Root Cause Summary

The failing `typecheck` run is concentrated in frontend test files. The errors fall into four groups:

1. Test fixtures no longer satisfy stricter shared/frontend type definitions.
2. Several tests cast mocked functions unsafely, which newer TypeScript rejects.
3. A few tests rely on implicit `any` or `unknown` values.
4. One CodeMirror/Monaco-style test mock is typed too loosely for current compiler settings.

## Planned Changes

### 1. Align test fixtures with current shared types

Update test data so it includes all required fields for `Tag`, `Folder`, `TestCase`, `ApiKey`, and `BambooPlanDetails`.

Files to update:
- `frontend/src/components/ui/TagSelector.test.tsx`
- `frontend/src/components/ui/FolderSelector.test.tsx`
- `frontend/src/components/test-cases/ProjectTree.test.tsx`
- `frontend/src/components/test-cases/TestCaseList.test.tsx`
- `frontend/src/components/embedded-scenarios/EmbeddedScenarioForm.test.tsx`
- `frontend/src/components/settings/ApiKeysSettingsForm.test.tsx`
- `frontend/src/components/expedio-runner/PlanDetailsTable.test.tsx`
- `frontend/src/components/expedio-runner/ProjectCard.test.tsx`
- `frontend/src/lib/gherkin.test.ts`

Implementation approach:
- Add the missing required properties directly to the fixtures.
- Reuse the smallest possible consistent shapes rather than weakening product types.

### 2. Fix mocked Zustand hook typing

Replace unsafe casts of `useAppStore` with `vi.mocked(...)` or safe intermediate typing so mocked implementations satisfy Vitest and TypeScript.

Files to update:
- `frontend/src/app/admin/prompts/page.test.tsx`
- `frontend/src/app/admin/prompts/[id]/page.test.tsx`
- `frontend/src/lib/useProjectScope.test.ts`

Implementation approach:
- Remove direct casts like `as ReturnType<typeof vi.fn>` on the store hook.
- Type selector callbacks explicitly enough to avoid self-referential inference.

### 3. Tighten editor and browser test mocks

Fix the editor test mock and browser globals so strict TypeScript accepts them.

Files to update:
- `frontend/src/components/editor/GherkinEditor.test.tsx`
- `frontend/src/components/test-suites/TestSuiteForm.test.tsx`

Implementation approach:
- Give the mocked editor constructor a typed `this`.
- Guard or assert callback tuple entries before use.
- Replace the `delete window.location` pattern with a safer typed override.

### 4. Fix `unknown` error assertions in API client tests

Update tests that read properties from caught errors so they first narrow to `ApiError`/`Error` shape.

Files to update:
- `frontend/src/lib/api/client.test.ts`

Implementation approach:
- Prefer `await expect(...).rejects...` where practical, or explicitly narrow the caught error before property access.

## Verification

After implementation:

1. Run `npm run typecheck`.
2. If `typecheck` passes, stop there.
3. If new TypeScript errors surface after these fixes, address only the newly exposed blockers and rerun `npm run typecheck`.

## Notes

- Current evidence points to test maintenance drift after shared type tightening, not a runtime regression in application code.
- I do not plan to relax production types unless investigation during implementation proves a shared type is incorrectly strict.
