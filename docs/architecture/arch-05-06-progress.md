# ARCH-05 / ARCH-06 migration progress

Issues: [#166](https://github.com/rizaqpratama/testsaurus/issues/166) Test Execution
and [#167](https://github.com/rizaqpratama/testsaurus/issues/167) Intelligence.
ARCH-05 is migrated first on `refactor/arch-05-test-execution`, branched from
`test/e2e-migration-journeys` (the E2E safety net) and merged with `origin/dev`.
Target: `release/refactor-hexagon-arch`. The commands use Yarn 4; the issue text
that mentions npm is stale.

## Approach

`TestRunsService` stays in place and operations leave it one at a time. Every
existing route keeps exactly one active handler, so the large service spec remains
a behavior check until its last method moves. Progress is measured by the
architecture exception inventories falling, not by files moved.

Before each transaction-sensitive PR, record in the PR the current isolation, lock
order, failure behavior and post-commit effects, then prove rollback by injecting a
participant failure.

## Baseline (after the `dev` merge and Jira split)

| Inventory | Total | ARCH-05 | ARCH-06 |
| --- | --- | --- | --- |
| Import exceptions (`exceptions.json`) | 217 | 45 | 12 (+3 shared ARCH-03/06) |
| Legacy HTTP operations (`legacy-operation-exceptions.json`) | 141 | 68 | 47 |

Baseline revision for startup comparisons: `d33874e` (the last code change in Phase 0;
later Phase 0 commits are documentation only). Compare each ARCH-05 PR's `HEAD`
against it.

Validation at the baseline: backend 1,205 tests passing (152 skipped without
fixtures), backend typecheck clean, architecture lint and cycle check pass with zero
documented cycles. The startup comparison of `b510bc6` (the `dev` merge) against
`d33874e` (the Jira split) passed: real startup, restart, auth, storage and database
checks, with exact route and OpenAPI parity.

## Phase 0 decisions

- `dev` was merged. Its `GET test-runs/:runId/review/invalid-gherkin` route reads
  catalog data through `CatalogReviewFacade.projectCaseIds` and
  `ExecutionCatalogFacade.runnableDefinitions`, not `test_cases` SQL. It stays on the
  legacy review controller under an ARCH-07 (D-01) exception.
- `JiraService` no longer imports Execution types. `JiraCommentRenderer`
  (`test-execution/adapters/issue-tracker`) renders run-item comments; golden
  snapshots were captured from the previous implementation before the move. Four
  helpers that nothing called were dropped. Execution and Intelligence both still use
  the shared `JiraService` transport until each gets its own adapter (A3 and ARCH-06).
- `test-run-reports/` is in ARCH-05 scope; the baseline already assigned its routes to it.
- `automation-health-check` already belongs to Test Management and is out of scope.

## Per-PR checklist

```bash
yarn architecture:check
yarn test:architecture
yarn workspace testsaurus-backend typecheck
yarn workspace testsaurus-backend vitest --config vitest.config.mts run <affected specs>
node backend/scripts/validate-arch01-startup.cjs <baseline-rev> HEAD <output-dir>
```

The startup comparison starts both revisions against disposable PostgreSQL and S3
and compares routes, OpenAPI, auth, schema and restart behavior. Run the relevant
`e2e/` journeys for the affected flow. Report skipped external-service tests.

## PR log

| PR | Scope | Status |
| --- | --- | --- |
| Phase 0 | `dev` merge, Jira rendering split, ownership map, baseline | done |
| A1 | Entities to `test-execution/domain`, remove `forwardRef` | done (`5bf7602`): 19 entities moved, both `forwardRef`s removed; startup comparison against `d33874e` passed with exact route/OpenAPI/schema parity |
| A2 | Archival, automation reporting, notification settings, reports, dashboard reader | not started |
| A3 | CI, issue-tracker and artifact adapters; Platform scheduling contract | not started |
| A4 | Read operations: run lists/details, executions | not started |
| A5 | Manual flows: create/update, items, outlines, executions, snapshot sync | not started |
| A6 | Artifacts and Jira comments | not started |
| A7 | Pure JUnit/Allure parsers, then ingestion | not started |
| A8 | Dispatch, rerun, stop, sync, correlation, scheduled executors | not started |
| A9 | Remove the service and legacy modules; backup participant | not started |
