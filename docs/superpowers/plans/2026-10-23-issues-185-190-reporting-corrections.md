# Issues #185 and #190 — requirements confirmation and implementation plan

Date: 2026-10-23
Base: `origin/dev`, commit `85e5c36d9e9c9f110335037ff11eeb440f0ac47a`
Branch: `codex/issues-185-190-reporting`

Sources:
- https://github.com/rizaqpratama/testsaurus/issues/185
- https://github.com/rizaqpratama/testsaurus/issues/190

This document records source inspection and the implementation plan. Production data claims in the issues have not been independently verified.

## Implementation status

Application changes and documentation are implemented in this worktree: coverage eligibility and definition version 2, version-aware capture uniqueness and migration registration, and outcome-independent finished-execution selection for Error Rate. Existing readers and frontend contracts consume these changes without source changes.

Per the user's follow-up, testing is deferred. Test files and fixtures have not been updated, and no tests, typechecks, builds, browser checks, or database migrations have been run. Existing tests asserting the old denominator/completed-only selection and the persistence fixture without priority still require updates before the suite can validate the new behavior. The test and consumer-verification steps below remain pending for the later testing pass.

The migration retains version-1 captures and guards rollback when project/day duplicates span definitions. Deployment and schedule triggers remain pending; the backend registers the migration for startup execution.

## Requirements assessment

### #185: Test Coverage

The issue's diagnosis matches the current dev source. `eligibleCoverageQuery()` restricts project, active status and non-embedded cases, but neither priority nor coverage category. `summarizeCoverage()` includes every category in the denominator. Both daily captures and live project overview use these helpers.

Confirmed calculation:

```text
eligible population = current project's active, non-embedded source cases
                      with priority in {high, medium}
                      AND coverage in {auto, modified, stale, manual}
eligibleCount = number of eligible source cases
autoCount = eligible source cases whose coverage is auto
coveragePercent = 100 * autoCount / eligibleCount
```

- All eight priority/category combinations qualify.
- Low and critical priorities are excluded, even when automated. This is explicit product scope, not a conventional priority ordering assumption.
- Skipped, other, null and legacy coverage values are excluded from all counts and the category breakdown.
- Keep `modified`; do not add `modify` to the domain.
- Modified, stale and manual count only in the denominator.
- Each source case, including a Scenario Outline, counts once. Do not join expanded execution items.
- No eligible cases means zero counts, null percentage and `no_eligible_cases`.
- Live overview and dashboard snapshots use the same definition, but can differ after edits because their observation times differ. Do not promise numerical equality between a live read and an earlier daily capture.
- The separate overall `testCases.total` statistic stays unchanged.

The nine-case example's expected result is correct: 4 eligible, 1 automated, 25%. Its reported old result of 9/3 is consistent with the current implementation when all nine cases meet the existing base filters.

### #185: saved-definition transition

Recommended implementation decision:

1. Bump `TEST_COVERAGE_DEFINITION_VERSION` from 1 to 2.
2. Retain version-1 rows as historical evidence. Do not recompute past dates from today's mutable case records: saved aggregates lack historical priority membership.
3. Change uniqueness from `(projectId, captureDate)` to `(projectId, captureDate, definitionVersion)`, updating both the database migration and entity index metadata.
4. Make capture existence checks version-aware. A day containing a version-1 row can receive a version-2 capture; subsequent version-2 retries return `existing`.
5. Preserve the project row lock and first-successful-capture immutability within each version/day.
6. Keep the reader's version filter for points and oldest/newest metadata. Dashboard defaults read version 2, never a mixed trend. Periods with only version-1 captures show gaps/no current-definition snapshot.
7. Keep widget `metricVersion` at 1 unless implementation discovers a widget-config incompatibility. It currently versions the widget contract; the reporting definition is independently versioned by the shared constant. The provider currently uses the reader default, not a definition saved in widget config.

This resolves the issue's same-day collision without deleting old evidence. Migration rollback must explicitly handle coexisting rows; it must not silently delete one version to restore the older unique index. Prefer a guarded rollback that refuses when duplicate project/day rows exist and explains the prerequisite.

### #190: Error Rate

The issue's root cause matches dev: `candidatesForRun()` requests only `status: 'completed'`, while `finalizeGithubResults()` marks finished executions `failed` when failed/error items exist and sets `finishedAt`.

**User-confirmed requirement:** include finished executions only. Still-running executions with recorded results do not contribute.

Precise eligibility and calculation:

- Start with selected automated test runs belonging to the project.
- Do not filter executions by overall outcome status. Require a non-null `finishedAt` within the existing inclusive 90-day lookback.
- A finished partial execution qualifies on the same terms as a finished completed or failed execution.
- Item `passed`, `failed` and `error` count as executed. Failed plus error form the numerator.
- Skipped, not-executed and all other item statuses contribute to neither count.
- No eligible items means no candidate/source row. This naturally excludes empty dispatch failures and created runs with no results.
- Preserve newest-first ordering, IQR outlier filtering, the newest 30 retained candidates per run, weighted aggregate counts, four-decimal snapshot storage and existing availability handling.
- Preserve scheduling, retention and append-only calculation behavior. Error Rate currently saves a new snapshot per calculation, including manual refreshes; it is not unique per day like Test Coverage.

The supplied production execution IDs and counts are incident evidence, not hard-coded test inputs or independently verified data. The issue does not specify failed/error totals, so a corrected percentage cannot be inferred from 74 + 50 eligible items alone. Existing outlier filtering can also exclude otherwise eligible candidates.

Old Error Rate snapshots remain saved calculations made by the previous code. A post-deployment refresh produces a new corrected calculation; past points are not silently rewritten. Historical repair or Error Rate definition versioning would be additional scope requiring historical selection/result evidence.

## Implementation sequence

### 1. Regression fixtures

- Update coverage unit tests to describe version-2 eligibility and reject excluded categories defensively in the summary.
- Extend the PostgreSQL fixture with priority and nullable coverage data. Cover all eight allowed combinations, low/critical automated exclusions, null/legacy/skipped/other exclusions, project isolation, inactive/embedded cases, outlines counted once, and excluded-only/empty projects.
- Replace the automation unit test that currently asserts completed-only selection. Cover completed, failed, partial, missing-finish, expired, zero-result and fully passing/failing executions with realistic repository selection behavior.

### 2. Coverage query, summary and persistence

Files: `backend/src/coverage-reporting/coverage-summary.ts`, `coverage-reporting.service.ts`, `project-test-coverage-snapshot.entity.ts`, `shared/src/test-coverage.ts`, and a new migration.

- Apply both allowed-value predicates to the source query before aggregation.
- Sum only allowed coverage categories; keep the existing response shape, with excluded category keys zero, to avoid unnecessary client-contract changes.
- Introduce a dedicated eligibility constant if useful; do not narrow the broader domain category enum.
- Implement version 2, the version-aware capture check and composite unique index described above.
- Verify the live overview continues using the shared helpers and does not alter unrelated totals.
- Test migration preservation of version-1 rows, same-day old/new coexistence, same-version retry/concurrency and guarded rollback.
- Test that reader points, latest, missing days and bounds metadata exclude other definitions.

### 3. Error Rate candidate selection

Files: `backend/src/automation-reporting/automation-reporting.service.ts` and its tests.

- Remove the overall-status restriction; retain the finish-time guard, lookback and ordering.
- Keep existing item-level aggregation and outlier/cap stages.
- Verify selected-run counts include an empty selected run while contributing counts and source rows include only retained eligible executions.
- Add PostgreSQL-backed calculation coverage with real execution/item records. Existing automation persistence tests focus on readers; mocked aggregation alone would not prove SQL item exclusions.
- Verify a fresh saved calculation is returned by the current-report and dashboard history paths with reconciled source evidence.

### 4. Consumer verification and documentation

- Exercise Test Coverage metric/reader integration and all six view contracts using corrected snapshot data.
- Exercise Error Rate widget/view rendering with a corrected nonzero-denominator response and verify it displays the rate rather than `No eligible results`.
- Update `docs/backend/modules/dashboards.md` and `docs/backend/modules/projects.md` with coverage eligibility, definition transition, observation-time distinction, finished-execution inclusion and refresh behavior.
- Correct the existing dashboards documentation's statement that overview retains a separate legacy coverage definition: current dev already shares the helper.
- Prefer existing rendering and contracts; frontend source changes are needed only if verification reveals a display problem. Read `DESIGN.md` and applicable frontend skills before any UI changes.

### 5. Validation and rollout preparation

- Run focused coverage service/persistence, dashboard metric, automation service/reader and frontend coverage/error-rate tests.
- Run PostgreSQL tests against a disposable database with `DASHBOARD_TEST_POSTGRES`; these suites use fixed fixture tables and must run separately as documented. Never use the active development database.
- Run shared tests and relevant backend/frontend/shared typechecks. Report unrelated baseline failures separately.
- Inspect the final diff and migration consistency, then run `graphify update .` in this isolated worktree after code changes.
- Prepare a rollout note: apply migration, deploy compatible application, trigger coverage capture and Error Rate refresh through the existing scheduler controls, then verify current-definition snapshots and contributor totals. Production execution is outside this planning task.

## Completion evidence

- Coverage reproducer: eligible 4, auto 1, percentage 25%; excluded categories zero.
- Finished failed and partial executions contribute their item counts; unfinished and zero-eligible executions do not.
- All-pass results produce 0%; all-fail/error results produce 100%, subject to preserved outlier filtering when enough candidates exist.
- A version-1 capture and a version-2 capture coexist on one day, with only version 2 in default coverage history.
- Repeated/concurrent version-2 capture keeps one saved row; neither old history nor unrelated case totals changes.
- Targeted tests pass, and any unavailable database/browser verification is stated explicitly.
