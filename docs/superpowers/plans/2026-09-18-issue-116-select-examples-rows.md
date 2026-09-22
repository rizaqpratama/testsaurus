# Issue #116: Select a Subset of Examples Rows for Automated Dispatch

## Goal

Allow an automated execution draft to include or exclude individual Scenario
Outline Examples rows. Membership belongs to the execution's immutable parent/
child items, never to `TestRunConfiguredTestCase`, and freezes when dispatch
starts.

## Implementation plan

1. Add a validated `rowRef` DTO and execution-scoped add/remove endpoints with
   project write authorization.
2. Implement transactional, pessimistic execution locking for membership
   mutations. Validate run, execution, immutable source parent, effective global
   row index, and draft status. Make add idempotent, remove child-only, and keep
   empty parents.
3. Preserve selected child membership during pristine automated configuration
   synchronization while keeping all rows selected for a newly created draft.
4. Refactor dispatch/rerun locking and lifecycle so selected membership is
   validated and frozen before the GitHub request; failures transition normally
   without reopening membership.
5. Resolve dispatch tokens from selected children: bare `REF` when all rows are
   included, otherwise `REF#IDX`; deduplicate case IDs and refs.
6. Update the workflow contract/example to derive pytest `-m` from the REF part
   while forwarding complete row tokens.
7. Keep ingest scoped to the dispatched execution snapshot and ensure summaries
   exclude parents and removed children.
8. Add frontend API methods and draft configuration controls for displaying,
   adding, and removing outline rows; render only selected rows in results.
9. Add backend, frontend, API, concurrency, dispatch, and regression tests for
   the acceptance criteria.
10. Update module/CI documentation and run tests, typecheck, build, diff checks,
    and `graphify update .`.

## Key files

- Backend: `test-runs.controller.ts`, `test-runs.service.ts`, new row DTO,
  `test-run-reference.ts`, execution/item tests.
- Frontend: `lib/api/test-runs.ts`, `AutomationConfigurationPanel.tsx`,
  `TestRunDetail.tsx`, related tests.
- Workflow/docs: `docs/examples/github-run-test.yml`,
  `docs/ci/github-workflow.md`, `docs/backend/modules/test-runs.md`.

## Verification

```bash
npm run test:backend
npm run test:frontend
npm run typecheck
npm run build
git diff --check
graphify update .
```
