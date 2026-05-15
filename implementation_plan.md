# Implementation Plan

RequestFeedback: true

## Objective
Fix backend unit test failures introduced during Jest -> Vitest migration, starting with `backend/src/test-runs/test-runs.service.spec.ts` where Nest DI fails to resolve constructor dependency index 10 (`StorageService`).

## Findings
- `npm run test --workspace=backend` fails with 20 failing tests, all in `test-runs.service.spec.ts`.
- Root runtime error: Nest cannot resolve `TestRunsService` dependency at constructor index 10.
- Constructor index 10 in `TestRunsService` maps to `StorageService`.
- Spec currently defines `vi.mock('../storage/storage.service', () => ({ StorageService: {} }))`, which likely invalidates runtime injection token metadata in Vitest.

## Execution Plan
1. Remove/adjust fragile Vitest module mock in `backend/src/test-runs/test-runs.service.spec.ts` so Nest DI sees the real `StorageService` class token.
2. Keep mocking behavior via provider override only: `{ provide: StorageService, useValue: storage }`.
3. Re-run `npm run test --workspace=backend` and confirm whether all backend tests pass or reveal next migration issues.
4. If additional Vitest-specific failures remain, fix them in-place with minimal, scoped edits and re-run tests.

## Scope
- Primary file: `backend/src/test-runs/test-runs.service.spec.ts`
- Secondary files only if new failures require follow-up fixes.

## Validation
- Command: `npm run test --workspace=backend`
- Success criteria: no DI-resolution failures; backend test suite passes.
