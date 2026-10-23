# Manual testing — issues #185 and #190

Branch: `codex/issues-185-190-reporting` (compare against `dev`).
Status: prepared for user execution; no tests or migrations have been run by the agent.

## Setup and refresh controls

1. Use an isolated test environment/database and this branch. Start backend and frontend normally; backend startup runs registered migrations. Confirm migration `VersionTestCoverageSnapshotUniqueness1792713600000` succeeds.
2. Sign in with super-admin access for `/admin/schedules`, and project permissions to edit cases/runs, configure measurement, and read dashboards.
3. Use fresh fixture projects so existing cases, execution history, and today's saved captures do not change expected totals. Create fixture cases before the project's first version-2 capture of the UTC day.
4. In `/admin/schedules`, trigger **Project test coverage snapshot** (`project-test-coverage`) or **Project automation failure-rate reporting** (`project-automation-failure-rate`) as specified below. Wait for the schedule execution to succeed before refreshing the dashboard. These jobs process all applicable projects in this test environment.
5. Optional API equivalent: find the relevant job's ID with `GET /api/v1/schedules`, then `POST /api/v1/schedules/:id/trigger`; check `GET /api/v1/schedules/:id/executions` for completion. Use your existing authenticated API client. Trigger acceptance alone does not prove calculation completion.
6. Set dashboard periods to include the actual UTC capture/calculation date. Saved dates use UTC, even when testing in Asia/Jakarta.

Dashboard Refresh reads saved reports; it does not run either calculation job. Coverage keeps the first capture per project/day/version. Error Rate creates a new snapshot each calculation, including same-day reruns.

## A. Coverage: primary reproduction

In a new project, create the following active, non-embedded source cases:

| Case | Priority | Coverage | Eligible | Automated |
| --- | --- | --- | --- | --- |
| 1 | high | auto | yes | yes |
| 2 | medium | modified | yes | no |
| 3 | high | stale | yes | no |
| 4 | medium | manual | yes | no |
| 5 | low | auto | no | no |
| 6 | critical | auto | no | no |
| 7 | high | skipped | no | no |
| 8 | medium | other | no | no |
| 9 | medium | null or legacy value | no | no |

Use existing fixture tooling or a disposable-database fixture for null/legacy data if the normal API rejects it; do not weaken API validation to create the fixture. Without case 9, the corrected expected totals remain the same.

- [ ] Check live overview (`GET /api/v1/projects/:id/stats`): eligible **4**, automated **1**, coverage **25%**; category counts auto/modified/stale/manual each **1**, skipped/other/unknown each **0**.
- [ ] Trigger coverage capture, then check Dashboard → Test Coverage: **1 / 4**, **25%**. Inspect number, pie, donut, line, bar and table views. Pie/donut eligible category counts sum to **4**; table excluded categories are zero. With only one saved point, line/bar have one numeric observation and may have gaps elsewhere.
- [ ] Confirm overall `testCases.total` still includes every created source case (**9** with case 9), independently of coverage eligibility.

## B. Coverage: boundaries and counting

Use separate fresh projects for these fixtures, preparing data before each first daily capture:

- [ ] Create all eight combinations of priorities high/medium and categories auto/modified/stale/manual. Expected eligible **8**, auto **2**, coverage **25%**, each included category **2**.
- [ ] Add draft/deprecated cases and embedded cases marked high/auto to that project; totals remain **8 / 2 / 25%**. Add cases in a different project; the original project's totals stay unchanged.
- [ ] Make one eligible manual source case a Scenario Outline with multiple examples. It contributes **one**, regardless of example count.
- [ ] Project containing only excluded cases: eligible **0**, auto **0**, percentage **null**, availability **no_eligible_cases**. UI must not imply 0% coverage or a numeric trend point. Repeat with an empty project.
- [ ] After capturing A, change its medium/manual case to auto. Live overview becomes **2 / 4 / 50%**. Trigger coverage again on the same UTC day: the saved version-2 snapshot stays **1 / 4 / 25%**, with the same ID. This is expected daily immutability.
- [ ] Optional: trigger simultaneous coverage refreshes in an isolated environment; only one row per project/day/version is retained and no duplicate-key error occurs.

## C. Coverage: upgrade and historical snapshots

Prepare this scenario before applying the new branch: use the prior `dev` backend and a disposable database to capture version 1 for a fixture project. Record its snapshot ID, date, counts and percentage. Stop the old backend, then start this branch against the same test database on the same UTC day. Avoid running old and new application instances concurrently.

- [ ] Startup migration succeeds without deleting or rewriting the recorded version-1 row.
- [ ] Trigger coverage capture: a **new version-2 row** is saved for the **same project and UTC date**. Both rows remain present; version 1 retains its original values.
- [ ] Trigger capture again: no second version-2 row appears.
- [ ] Default dashboard history uses only version 2. A period containing only old-definition captures shows no current-definition data; it never substitutes a version-1 percentage.
- [ ] Inspect oldest/newest metadata and missing days: these reflect version-2 captures only.

Optional read-only SQL evidence (replace the ID with the fixture project ID):

```sql
SELECT id, "projectId", "captureDate", "definitionVersion",
       "eligibleCount", "autoCount", "coveragePercent", "categoryCounts"
FROM project_test_coverage_snapshots
WHERE "projectId" = 123
ORDER BY "captureDate", "definitionVersion";
```

Optional rollback check, on a disposable clone only: reverting the uniqueness migration must refuse while two definitions share a project/day, preserve both rows, and leave the version-aware index intact. Do not resolve duplicates by silently discarding history.

## D. Error Rate: failed and partial execution reproduction

In a fresh project, select three automated runs in Test Runs Measurement settings. Give A and B exactly one recent finished execution each; C has no eligible results. Use controlled fixture tooling for a finished `partial` execution if ingestion/UI cannot create that state. Keep other execution history absent, so IQR filtering and the 30-result cap cannot affect these expected values.

| Run | Execution state | Finish time | Passed | Failed | Error | Skipped | Not executed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | failed | recent, non-null | 5 | 3 | 2 | 2 | 1 |
| B | partial | recent, non-null | 4 | 1 | 1 | 1 | 1 |
| C | created/empty dispatch failure | absent or recent | 0 | 0 | 0 | any | any |

- [ ] Trigger Error Rate reporting and wait for success. Current report (`GET /api/v1/projects/:id/automation-failure-rate`) shows selected runs **3**, contributing runs **2**, executed **16**, failed **4**, error **3**, rate **43.75%**, availability **ready**.
- [ ] Dashboard Error Rate shows **43.75%** rather than “No eligible results.” Inspect number, line, bar and table views; history may include previous saved calculations if you reused a project.
- [ ] Contributor evidence for the new snapshot has two rows: A executed **10**, failures/errors **5**, rate **50%**; B executed **6**, failures/errors **2**, rate **33.3333%**. Saved contributor counts reconcile to the project calculation. The project rate is weighted **7 / 16**, not the mean of the two percentages.
- [ ] Add a fourth measured run with recorded passed/failed/error items but **null finishedAt**. Recalculate: selected **4**, contributing **2**, executed **16**, rate **43.75%**. No contributor row for the unfinished execution.
- [ ] Add eligible results on an unselected run or another project's run. Original project totals remain unchanged.

## E. Error Rate: edge cases and preserved rules

Use independent fresh projects or isolated run selections for each test:

- [ ] One finished all-pass execution: **0%**, availability **ready**, nonzero denominator.
- [ ] One finished all-failed/error execution: **100%**, availability **ready**.
- [ ] Only skipped/not-executed/other results or no results: executed **0**, rate **null**, **no_eligible_results**, no contributor rows. Empty dispatch failures also contribute nothing.
- [ ] Completed, failed and partial executions with identical eligible items and finish times produce identical item counts regardless of overall status.
- [ ] Execution just inside 90 days contributes; just outside does not. Exact-boundary verification needs a controlled calculation clock because real time advances between fixture creation and triggering.
- [ ] Cap regression: one selected run with 31 recent finished executions, all at the same rate, contributes the newest **30**; verify contributor execution IDs. Equal rates avoid IQR exclusions.
- [ ] IQR regression: one run with five executions at rates **10, 10, 10, 10, 100%** retains four at 10%, excluding the 100% outlier. Use 10 eligible items per execution so the rates are exact.
- [ ] Recalculate on the same UTC day: a new snapshot ID appears, earlier snapshot/evidence remain unchanged, and the number view uses the latest overall calculation.

For the original issue's runs 146/161/182, if still available in a test copy, compare a new snapshot with the old incident snapshot. Verify eligible failed executions can contribute and the empty run cannot. Do not assume a specific percentage from the issue's 74/50 counts alone; inspect failed/error counts and any other candidates subject to IQR filtering.

## Record results

For each failure, save the branch commit, project/run/execution IDs, schedule execution ID, snapshot ID, UTC calculation time, expected versus actual counts, and a screenshot or API response. Note whether the result came from live overview or saved history.

Automated regression updates are still pending: existing tests assert the old coverage denominator and completed-only execution filter, and the coverage PostgreSQL fixture lacks priority. Those tests need updating before they can validate this implementation; no automated passing result is claimed.
