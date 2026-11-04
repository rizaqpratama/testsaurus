# Dashboard Coverage and Error Rate — Implementation Plan

Date: 2026-10-27

Branch: `codex/fix-dashboard-coverage-error-rate`

Base: `origin/dev` at `ecfafd2` (fetched before branch creation).

Issues:

- [#185 — Restrict Test Coverage eligibility](https://github.com/rizaqpratama/testsaurus/issues/185)
- [#190 — Include failed and partial executions in Error Rate](https://github.com/rizaqpratama/testsaurus/issues/190)

Status: implemented and verified locally. Application deployment and production reporting refresh remain pending.

## Agreed behavior

Test Coverage counts source cases in the current project satisfying all of:

```text
status = active
isEmbedded = false
priority IN (high, medium)
automationTestCoverage IN (auto, modified, stale, manual)
```

`eligibleCount` counts that population; `autoCount` counts its `auto` subset.
`coveragePercent = autoCount / eligibleCount * 100`. An empty population stores
zero counts, a null percentage, and `no_eligible_cases`. A Scenario Outline counts
once as a source case. Keep the stored enum spelling `modified`.

Error Rate uses the selected automated runs and their finished executions,
regardless of overall execution outcome. Passed, failed, and error items count
as executed; failed plus error form the numerator. Other item statuses contribute
nothing. Retain the finish-time 90-day lookback, newest-first ordering, IQR outlier
filtering, at-most-30 retained executions per run, weighted counts, and four-decimal
storage. A candidate can still be removed by the existing IQR policy.

**User decision:** executions without `finishedAt`, including unfinished partial
executions with recorded results, remain excluded. Finished partial executions
are included. Do not invent completion timestamps or change ingestion behavior.

## Findings from the current branch

- `coverage-reporting/coverage-summary.ts` filters project, active status, and
  embedded cases, but lacks both new eligibility predicates. The summary currently
  includes skipped/other/unknown in its denominator.
- `ProjectsService.getStats()` shares the query and summary with daily coverage
  capture, so one selector change can keep live overview and snapshots consistent.
  The separate overall `testCases.total` must retain its current meaning.
- `TEST_COVERAGE_DEFINITION_VERSION` is 1. The coverage reader already filters
  points and history metadata by definition version.
- Coverage capture returns `existing` for any snapshot on the same project/day,
  and the database enforces unique `(projectId, captureDate)`. A version bump alone
  therefore cannot create a corrected snapshot on a day already captured.
- `AutomationReportingService.candidatesForRun()` queries only `status: completed`.
  GitHub ingestion marks finished executions with failed/error results as `failed`
  and sets `finishedAt`, causing valid result items to be dropped.
- Existing tests encode both old behaviors. Coverage persistence fixtures lack
  priority and nullable category data; Error Rate service tests mock candidate
  queries, so a real database calculation regression is needed.

## 1. Correct the shared Coverage population (#185)

- [x] In `backend/src/coverage-reporting/coverage-summary.ts`, add the priority and
  coverage allowlists to the source query before grouping. Keep all current
  project/status/embedded predicates and avoid joins that multiply source rows.
- [x] Make `summarizeCoverage()` count only auto/modified/stale/manual, including
  when passed unexpected grouped rows directly. Preserve the existing category
  response shape for compatibility, with excluded categories set to zero.
- [x] Keep overview and snapshot consumers on these shared helpers; do not add a
  second calculation or filter in the UI.
- [x] Update unit coverage in `coverage-reporting.service.spec.ts` and
  `projects/projects.service.spec.ts` for allowed categories, unexpected/null
  categories, empty/excluded-only populations, and percentages.

## 2. Introduce Coverage definition version 2 (#185)

Recommended transition: retain version 1 as historical data and capture version 2
from deployment onward. Old aggregates have no dated priority membership, so they
cannot be reliably recalculated from today's cases. Do not backfill, relabel, or
overwrite version 1 snapshots.

- [x] Set `TEST_COVERAGE_DEFINITION_VERSION = 2` in `shared/src/test-coverage.ts`.
  Keep widget metric/view versions unchanged because their configuration and
  response contracts remain compatible.
- [x] Add a new migration and register it in
  `backend/src/database/database.config.ts`. Replace unique project/day indexing
  with unique `(projectId, captureDate, definitionVersion)` and align the entity
  index in `project-test-coverage-snapshot.entity.ts`. Align the database/entity
  default for new rows with version 2; existing rows keep their stored versions.
- [x] Include the current definition version in `captureProject()`'s existence
  check. Retain the project lock and first-successful-capture behavior within each
  project/day/version. A version 1 capture must not block a version 2 capture on
  the deployment day.
- [x] Keep default reader filtering on version 2 for points, latest, oldest/newest
  metadata, and missing days. Preserve explicit version 1 reads for historical
  inspection; default dashboard trends never mix the two definitions.
- [x] Test migration upgrade on an existing version 1 database and on a fresh
  database. Test reversal when no duplicate project/day exists. If versions
  coexist on a day, reversal must refuse with a clear error before changing the
  schema rather than delete history to restore the old uniqueness constraint.
- [x] Document that rolling back to version 1 application behavior after version 2
  captures requires a deliberate rollback procedure; an old unversioned existence
  check is not compatible with the new per-version capture contract.

## 3. Include finished outcomes in Error Rate (#190)

- [x] Remove the execution outcome-status restriction from `candidatesForRun()` in
  `backend/src/automation-reporting/automation-reporting.service.ts`. Selection
  continues to come from measured automated runs in the requested project.
- [x] Preserve the existing `finishedAt` requirement and inclusive 90-day cutoff,
  ordered by `finishedAt DESC, executionIndex DESC`. No status allowlist should
  discard finished recorded results, including failed, partial, or timed-out
  outcomes with eligible items.
- [x] Keep item SQL unchanged: executed = passed + failed + error; numerator =
  failed + error. Dispatch failures and skipped-only executions have no eligible
  items and produce no candidate/source row.
- [x] Keep outlier filtering, cap-after-filtering, snapshot/source persistence,
  schedule, cleanup, and current-report availability rules unchanged.
- [x] Update `automation-reporting.service.spec.ts` to replace the completed-only
  assertion and exercise candidate selection through snapshot/source generation.
  Include fully passing, fully failing, mixed failed, finished partial, null finish
  time, lookback boundary, and zero-result executions.
- [x] Retain existing Error Rate snapshots as saved historical calculations.
  The next normal or authorized manual refresh writes a new corrected calculation;
  multiple calculations on one day already work. No schema/formula-version change
  is proposed for this execution-selection bug. Document the correction date and
  that older saved values retain the prior selection behavior.

## 4. Add database and presentation regressions

### Coverage

- [x] Extend `coverage-reporting.persistence.spec.ts` fixtures with priority and
  nullable coverage; run both the original snapshot migration and the new migration.
- [x] Verify all eight high/medium × auto/modified/stale/manual combinations.
  Separately reproduce the issue's nine-case fixture: eligible 4, auto 1, 25%.
- [x] Exclude low/critical priorities (especially auto), skipped/other/null/legacy
  coverage, draft/deprecated cases, embedded cases, and other-project cases.
- [x] Verify source-row counting for outlines, empty and excluded-only projects,
  zero-auto populations, category reconciliation, and four-decimal storage.
- [x] Seed version 1 and capture version 2 on the same day; assert old data is
  unchanged, version 2 is captured once, and simultaneous retries yield one
  `created` and one `existing` result. Check subsequent-day behavior too.
- [x] Verify version 2 default history and explicit version 1 history independently,
  including version-specific metadata, gaps, latest-null, and no old-value fallback.
- [x] Update `projects/projects-stats.persistence.spec.ts`'s old all-category
  expectations. Compare live overview with a snapshot from the same unchanged
  source population, and verify overall `testCases.total` remains unchanged.
- [x] Extend `CoverageView.test.tsx` for the 1/4 snapshot across number, pie/donut,
  line/bar, and table views, plus the new-history gap and no-eligible cases.
  If presentation changes are needed, read `DESIGN.md`; remove obsolete wording
  that says unknown categories remain in the denominator. Retain compatible zero
  category fields, and ensure every displayed breakdown reconciles with eligibility.

### Error Rate

- [x] Add `automation-reporting.persistence.spec.ts` with actual PostgreSQL
  repositories for measured selections, automated runs, executions, items,
  snapshots, and sources. Do not mock `candidatesForRun()` or item aggregation.
- [x] Reproduce the issue's shape with three selected runs: finished failed
  executions containing 74 and 50 eligible items, and a created run with no
  executed items. Expect selected 3, contributing 2, executed 124, two saved sources,
  and the rate derived from the fixture's explicit failed/error distribution.
- [x] Add a finished partial execution with mixed qualifying/excluded items and
  assert its exact counts in the saved total and contributor evidence. Verify
  unfinished partial, unselected/manual/foreign-project runs, and empty dispatch
  failures do not contribute. Cover all-pass 0% and all-fail 100% independently of
  IQR removal, and retain the existing IQR/cap regression tests.
- [x] Read the newly calculated snapshot through `AutomationReportingReader` and
  `ErrorRateMetric`; verify saved totals reconcile with contributor counts.
- [x] Extend `ErrorRateWidget.test.tsx` with the corrected payload and assert the
  numeric rate, table/chart data, and contributor evidence are rendered instead of
  “No eligible results.” Retain null/no-data and latest-overall behavior tests.

## 5. Documentation, checks, and rollout

- [x] Update `docs/backend/modules/dashboards.md` for coverage v2 eligibility,
  per-version daily uniqueness, retained v1 history, gaps, and finished outcome
  selection for Error Rate.
- [x] Update `docs/backend/modules/projects.md` for the corrected live coverage
  population and explain that snapshot/live comparisons need unchanged source data.
- [x] Run focused backend unit tests for coverage, projects, Error Rate, their
  readers, and metric adapters; run focused frontend coverage/Error Rate view tests.
- [x] Run PostgreSQL persistence suites sequentially on disposable fixture
  databases. Existing dashboard suites use `DASHBOARD_TEST_POSTGRES=1` and the
  fixed port 35439 fixture; overview uses `OVERVIEW_TEST_POSTGRES_PORT` and its own
  database. These suites recreate tables and must not point at application data.
- [x] Run `npm run typecheck` and relevant shared/backend/frontend builds. Report
  any skipped database checks or unrelated existing failures explicitly.
- [x] After implementation, run `graphify update .` and review generated changes.
- [ ] After deployment, use the existing
  scheduler to capture coverage v2 and refresh Error Rate. Inspect dashboard/API
  results and saved contributors: 25% for the coverage fixture, numeric Error Rate
  for measured finished failed/partial executions, explicit gaps for old-only
  coverage periods, and no duplicate same-version daily captures on retry.

Suggested commit boundaries: coverage selector/tests; coverage version migration
and reader tests; Error Rate selector/database regressions; presentation tests and
documentation. All remain on the branch created for these two issues.


## Local verification results

- Backend unit/adapter/reader suites: 61 passed.
- Frontend Coverage and Error Rate view suites: 25 passed.
- Disposable PostgreSQL suites, run sequentially: 27 passed (8 coverage/version
  migration, 7 Error Rate calculation, 8 overview, 4 Error Rate history/evidence).
- Shared, backend, and frontend production builds passed. Frontend build emitted
  the existing dynamic filesystem tracing warning in `app/reference/route.ts`.
- Backend, frontend, and shared type checks passed. Full workspace typecheck did
  not complete: the untouched MCP package exhausted the default Node heap; an
  8 GiB retry was stopped after over five minutes without a result. MCP source,
  configuration, and dependencies are unchanged and it does not import shared.
  No MCP typecheck success is claimed.
- `graphify update .` completed using AST extraction.
- Migrations were exercised against disposable fixtures and the configured local
  development database. Production data and reporting schedules have not been changed.
- The disposable PostgreSQL container was removed after verification.


## Startup migration follow-up (2026-10-27)

The local database had already run `VersionTestCoverageSnapshotUniqueness1792713600000`,
which created `coverage_snapshot_project_day_version` and removed the old index,
but retained a version 1 column default. The new migration now verifies and reuses
a matching valid, unfiltered unique index, tolerates a missing legacy index, and
sets the default to 2. Incompatible index definitions fail before removing legacy
uniqueness or changing defaults.

Three PostgreSQL regressions cover the earlier upgrade, repeated execution, and
incorrect/partial indexes. The fixture now releases its migration query runner
instead of exhausting the connection pool as more migration cases are added.
All 8 coverage database tests, backend typecheck, and backend build passed.

A temporary backend startup check applied the migration to the configured local
database and returned `status: ok` from `/health`. All 217 coverage snapshots were
verified unchanged by comparing complete row hashes before and after startup.
The temporary backend process was stopped so the normal development stack can
use port 3001.


## Final code review and push validation (2026-10-27)

Reviewed the complete staged changes against `dev` at
`ecfafd2a72bdd5b7202252724c23a36757f8e181` using
`git diff --cached ecfafd2a72bdd5b7202252724c23a36757f8e181 -- .`.
The work was uncommitted at review time, so the staged comparison included all
new files as well as tracked edits. Spec sources were GitHub issues #185 and
#190, fetched through `gh`, and the user's finish-time clarification above.

- Standards axis, independently reviewed: 0 findings.
- Spec axis, independently reviewed: 0 findings.
- No additional implementation fixes were required by the final review.
- Focused feature checks: 113 passed, including 27 PostgreSQL regressions.
- Backend, frontend, and shared type checks passed.
- Full test command: `npm test -- --concurrency=1 -- --maxWorkers=2`.
  Backend: 1,050 passed, 96 skipped. Frontend: 1,808 passed, 7 skipped,
  9 failed in untouched `ProjectTree.test.tsx` (8) and
  `TestRunMeasurement.test.tsx` (1).
- All 9 frontend failures were reproduced using source archived directly from
  the unchanged `dev` baseline and the same installed dependencies: 9 failed,
  40 passed across those two files. They predate this branch and were left out
  of these reporting fixes. Full-suite success is not claimed.
- The separate MCP typecheck limitation recorded above remains; no MCP files
  were changed.

Commit groups: coverage eligibility/versioned snapshots (#185), finished
execution selection for Error Rate (#190), and reporting documentation.
