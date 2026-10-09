# Issue #109 — Key Metric Widget Addition Plan

Status: Error Rate (Part 2), Test Coverage (Part 3), and Test Case Health (Part 4) are implemented and committed. Failure Trends (Part 5) is implemented; Test Execution Summary remains planned. See [implementation flow](2026-10-07-dashboard-implementation-flow.md) and [module documentation](../../backend/modules/dashboards.md).

Parent: [Customizable project dashboard](2026-10-07-customizable-project-dashboard.md).
Architecture: [Metric providers, results, views, and access](../specs/2026-10-07-dashboard-architecture.md).

## Purpose and delivery order

Follow the [part-by-part implementation flow](2026-10-07-dashboard-implementation-flow.md) for working order and bounded completion gates. This document supplies each metric's behavioral contract and data/widget subtasks; it does not require implementing every metric in one change.

Track each ticket metric independently, including the prerequisite functions that supply reliable data before its widgets are enabled. Dashboard CRUD, ownership, multiple dashboards, admin defaults, and future sharing remain in the parent plan; they are not redefined here.

For each metric, deliver: product definition → source/provider and persistence if needed → authorized read API → registry/result adapters → widget views → drill-down and validation. A catalog entry is enabled only when its data contract works; no production stub values.

| Ticket metric | Decision status | Data readiness / next step |
| --- | --- | --- |
| Error Rate | Confirmed formula, snapshot source, period, number view | Extend existing reporting reads with saved history and snapshot identity; no new calculation. |
| Test Coverage | Formula/population, daily snapshots and latest-in-period view confirmed | Build the daily project summary from existing case columns, persist it, and read snapshots for values/history. |
| Test Case Health States | Population, summary/detail, bands, denominator, configurable last-10 window and 30-day recency confirmed | Build scenario histories and readers; remaining population refinements, identity and filter details below. |
| Test Execution Summary | Project-wide automated default and per-widget run selection confirmed; summary proposal accepted | Add completed-execution period aggregates, outcome distribution, execution table and exact-build drill-down. |
| Failure Trends | Execution-history source, formula, period, recurrence and widgets confirmed | Reuse scenario result selection/identity helpers; add period aggregates, rankings and exact-build drill-down. Never use Error Rate calculation/snapshots. |

All five ticket metrics are expanded below. Confirmed metric contracts are separate from remaining implementation refinements; approval of one metric does not approve another metric's formula or population.

## 1. Error Rate

### Confirmed product contract

- Product label: **Error Rate**. Canonical new dashboard metric key: `automation_error_rate`.
- Formula remains `(failedCount + errorCount) / executedCount * 100`.
- `executedCount` includes `passed`, `failed`, `error`; excludes skipped, other, and not-executed outcomes.
- Preserve existing selected automated runs, 90-day lookback, completed-result eligibility, IQR filtering, up to 30 retained results per run, weighted counts, rounding, scheduler and retention. Do not adjust calculation logic in this addition.
- Dashboard source: saved daily calculation results. No new rate calculation from raw test-run items.
- Selected period filters snapshot `calculatedAt`, not execution times. Bounds are UTC `[from, to)`.
- Number view: always the latest saved project calculation and its timestamp, independent of the selected period. Tie-break equal timestamps by snapshot ID. No saved calculation means unavailable; a null latest calculation stays unavailable without substituting an older numeric point. Period selection applies only to line/bar/table views.
- Line/bar/table views show saved calculation history. Gaps/null points do not become zero. A point is the rolling rate calculated that day, not a rate limited to that day's executions.
- Do not sum overlapping snapshot counts or average snapshot rates into a new period execution rate. Optional first/last percentage-point comparison is not yet approved.
- Keep legacy API/storage identifiers compatible behind the metric adapter; the label change does not require breaking `AutomationFailureRate`, `failureRate`, or existing reporting paths.

### Existing foundation

Reuse `backend/src/automation-reporting/automation-reporting.service.ts`, the snapshot/source entities, existing daily scheduler, and existing project run-selection settings. Snapshot rows already store calculation time, selected/contributing counts, executed/failed/error counts, and rate. Source rows already store contributing execution IDs and saved counts. Existing latest-report read is `GET /api/v1/projects/:projectId/automation-failure-rate`.

### E1 — Snapshot read functions and contracts

Files: automation reporting service/DTOs/controller; `shared/src/dashboard/`; existing shared reporting contract.

1. Add a history reader taking authorized project ID and validated period bounds, returning saved snapshot points in deterministic order plus retained-history boundaries and gaps/completeness metadata. Bound the maximum query range to retained history or return explicit partial-history metadata; validate request size.
2. Return both latest-in-period and latest-overall snapshots before interpreting null rates. Number uses latest-overall; line/bar/table use selected-period points. Keep their counts and snapshot identities independent.
3. Add numeric snapshot identity to the latest/current reporting response as a backward-compatible extension.
4. Add a paginated saved-contributor reader bound to a snapshot owned by the route project. Read stored source counts; use live run/execution lookup only for navigation availability.
5. Define current report versus historical point states separately. Historical selected-run counts are saved counts; current settings counts must not overwrite them. Today's no-selection state does not erase retained historical snapshots.

Suggested reads: existing reporting resource plus `/history?from=...&to=...` and `/snapshots/:snapshotId/contributors`. Require `READ_TEST_RUNS` and existing project/API-key restrictions. No recalculation endpoint or additional daily job.

Acceptance: all displayed rates match persisted snapshots; deterministic empty/null/latest behavior; contributors reconcile with the selected snapshot; formula/scheduler are unchanged.

### E2 — Metric provider and widget views

Files: dashboard metric registry/provider; shared result contracts; frontend generic view registry/adapters and metric-specific presentation.

1. Register `automation_error_rate`, required scopes, period schema, default view and supported number/line/bar/table variants.
2. Adapt saved reporting results into `automation_report` and `time_series` contracts. Preserve numerator/denominator/counts, snapshot IDs, and timestamps; do not perform a second calculation.
3. Add period controls with clear calculation-date semantics and a visible timestamp in the number view. Period selection changes data reads, not reporting configuration.
4. Add snapshot-bound contributor drill-down from both number and trend points. Distinguish missing/deleted live details from available saved evidence.
5. Explain rolling methodology, gaps, retention, stale current report, and population changes after project selection edits. Refresh re-fetches saved results, never recalculates them.

Acceptance: view switching preserves the metric definition; number view always agrees with the latest overall saved snapshot regardless of period; no forbidden raw-data fallback or silent missing-data zero.

### E3 — Verification

- Regression tests lock existing formula/IQR/lookback/cap/rounding behavior.
- Read tests cover period bounds, equal timestamps, missing days, multiple calculations per day, null latest result, no in-range calculation, retention limits, current selection changes, and historical counts.
- Authorization tests cover foreign project/snapshot, revoked membership, missing scope and restricted API keys.
- UI tests cover latest-overall Number independent of period, timestamp, line/bar/table gaps, period switching, no data, stale state, snapshot drill-down, and obsolete-response isolation.
- Run affected suites/typechecks during implementation; document baseline failures separately.

## 2. Test Coverage

### Confirmed data-source contract

- Calculate a Test Coverage summary for each project every day, independently of users opening dashboards.
- Persist each daily project summary in a dedicated PostgreSQL table using TypeORM migration/entity conventions.
- All Test Coverage widget values and trends read these saved snapshots. No live test-case aggregate or raw test-run query is used as a widget fallback.
- The daily job owns collection/calculation; the metric provider owns authorized snapshot reads; the renderer owns presentation. Reuse existing scheduler infrastructure.
- Historical points represent the saved project summary at capture time. Missing days and periods before collection began remain unavailable/gaps; do not reconstruct them from today's state.
- Part 3 uses a 01:00 UTC daily capture, four-decimal stored percentage, and project-total category counts. There is no automatic retention cleanup or dated contributor storage.

### Confirmed definition and formula

Test Coverage measures the percentage of eligible active project test-case records currently marked `auto`. It is recorded automation coverage, not code/requirement coverage or execution pass rate.

`coveragePercent = autoCount / eligibleCount * 100`

- Source columns already exist on `test_cases`: `status` (`active`, `draft`, `deprecated`) and `automationTestCoverage` (`auto`, `manual`, `modified`, `stale`, `skipped`, `other`). Use these typed columns; no second coverage/status field is needed.
- Eligible population: this project's records with `status = active` and `isEmbedded = false`. Exclude draft/deprecated cases and embedded scenarios.
- Numerator: eligible records with `automationTestCoverage = auto`.
- Denominator: all eligible records across auto/manual/modified/stale/skipped/other. Skipped and other remain included so reclassification cannot artificially raise coverage by reducing the denominator.
- Count each source test-case record once. A Scenario Outline counts once, regardless of example-row count. If the separate automation-qualification function uses row-level evidence, it must define how that evidence maps to the source record's automation classification.
- Zero eligible cases yields a null percentage and “No eligible test cases,” not 0%. Unknown/invalid legacy categories are included in the eligible total and separately flagged for data quality; never counted as auto.
- Save eligible total, category counts, numerator/denominator, nullable percentage, definition version and calculation timestamp in each daily project snapshot. Store percentage to four decimal places and round to one decimal only for display.
- Number view shows the latest snapshot within the selected period, with timestamp; no in-period snapshot is unavailable and a null latest result stays unavailable. Trends use saved snapshots; percentage changes are expressed in percentage points (60% to 65% is +5 percentage points).

### Separate automation-qualification function

The user corrected the earlier relationship: a separate function checks whether a test case still qualifies for `automationTestCoverage = auto`. This responsibility does not belong to Test Case Health States. Coverage consumes the persisted automation classification in its daily summary; it does not reimplement qualification criteria inside the metric provider or renderer.

Keep lifecycle `status`, automation classification and derived execution health distinct. Test Case Health States describes healthy/flaky/failing/unknown execution behavior and does not itself decide or update auto qualification. Define the separate qualification function's criteria, any category transitions, and whether it recommends or performs audited updates in its own scope. Existing inactivity-to-stale automation must be reviewed for reuse rather than duplicated. No failing/flaky health state automatically changes coverage classification under this plan.

If the separate qualification function is approved to update automation classifications, coordinate it before daily coverage capture and preserve earlier snapshots. Qualification evaluation → authorized/audited classification update → daily coverage snapshot → coverage widget. Its criteria, update policy, dependency timing and failure handling remain pending; do not make coverage delivery depend on the Test Case Health States widget.

### Part 3 implementation decisions and future extensions

The formula, population, snapshot approach and latest-in-period number view are confirmed. Part 3 chose the following bounded implementation; future extensions still need their own decisions:

| Decision | Options / implication |
| --- | --- |
| Precision | Store numeric(7,4), display one decimal, retain numerator/denominator and category counts. |
| Daily scheduling | Capture at 01:00 UTC after the existing 00:20 UTC automation health check; preserve the first successful daily capture. No automatic retention pruning until policy is agreed. |
| Filters | Project-wide baseline only. Historical folder/tag/suite/branch/environment filtering needs dated dimension evidence. |
| Drill-down | No historical case list in Part 3. Dated case/category membership must be stored before that can be offered. |
| Automation-qualification integration | Separate function's criteria for remaining auto, scenario-to-source rollup, category transitions, automatic versus recommended updates, and failure handling. Test Case Health States is independent. |

### Existing evidence and limitations

- `TestCase.automationTestCoverage` and existing project stats provide a current automation-status distribution, not proof of code or requirements coverage.
- The current project-stat percentage uses `auto / (manual + modified) * 100`, while its aggregate population excludes deprecated cases. This differs from the now-approved widget formula. Implement the new daily summary with the approved definition; changing the legacy stats response remains a separately scoped compatibility decision.
- The automation health-check job changes some active automated cases to stale after inactivity. That is a coverage-status input, not a flaky/failing classification.
- Audit events contain some status changes, but completeness of historical creation/deletion/import/change events has not been established. Do not assume audit logs can reconstruct correct past coverage.
- A dedicated coverage timeline source has not been established by this review. Do not infer historical coverage by filtering today's cases on `updatedAt`.

### C1 — Establish the coverage data function

Files during authorized implementation: existing coverage-owning domain module or a focused `backend/src/coverage-reporting/` module; shared contracts; service tests.

1. Define a typed `CoverageResult` with metric definition/version, numerator, denominator, nullable percentage, category counts where applicable, source identity, measured/calculated timestamps, availability, and completeness.
2. Implement one domain summary function for the approved meaning and population. The daily snapshot job calls it; widgets never call it to calculate live values. Do not duplicate formulas in widgets or legacy stats adapters.
3. Define source authorization and supported filter validation. Restrict ordinary automation inventory to its relevant project scopes; add any additional source-specific scopes before exposing other coverage types.
4. Reconcile existing overview semantics explicitly. Keep legacy stats compatible until an intentional migration is approved; no unrelated silent percentage correction.

Acceptance: the approved formula has known inputs and tests, a zero denominator is distinguishable from 0% coverage, and the function supplies genuine data independently of dashboard rendering.

### C2 — Daily project summary and snapshot persistence

1. Add a dedicated table, proposed name `project_test_coverage_snapshots`, with a numeric ID, project FK, logical snapshot date, capture/calculation timestamps, metric definition/version, approved summary values/category counts, availability, and source metadata. Exact summary fields follow the approved formula. Index project/date/time; cascade on project deletion.
2. Register a daily job with the existing scheduler to summarize every project, including projects with no eligible cases. Empty/unavailable summaries preserve their state, not a fabricated 0% value. Calculate each project from a transaction-consistent read and persist its complete summary atomically.
3. Use a per-project/logical-day uniqueness constraint and concurrency guard for idempotent scheduling/retries. Preserve a successfully captured day's summary; retries only fill absent/failed captures and must not silently replace history with later current-state values. A missed day's retry records its real capture time rather than claiming to reconstruct the earlier state. Final day/timezone and retry window remain to be defined.
4. Isolate project failures, record scheduler failure details, and permit retry without duplicating already saved summaries. Coordinate execution order with any coverage-status updater if its output is part of the approved summary; define this dependency before scheduling.
5. Implement authorized latest/history readers over saved snapshots only. Responses include snapshot identity, summary values, calculation time, logical day, availability, retained-history boundaries and completeness. Missing capture days remain gaps; no snapshot means unavailable. Refresh re-fetches saved results and does not recalculate.
6. Add retention cleanup only after policy is agreed. No historical backfill from current project records. Preserve definition/version changes so incompatible historical populations are not silently treated as the same trend.
7. Store enough dated membership/dimension evidence for any approved historical contributor drill-down. A project-total snapshot alone cannot answer arbitrary historical tag/suite/branch/environment filters or reproduce its contributing case list. Add dimension/source persistence explicitly if required; otherwise do not advertise those filters/detail claims.

Acceptance: retained history can explain each point's meaning, data source and freshness; partial ranges and failed capture are visible; capture and reads are independent of dashboard load.

### C3 — Register widgets and views

1. Register approved coverage metric keys and schemas. Keep automation category distribution distinct from a coverage percentage or code/requirements metric.
2. Number view shows the latest saved snapshot within the selected period, timestamp and numerator/denominator. Pie/donut/bar/table views use saved category data; line/bar/table history uses saved coverage points. No snapshot/null latest result remains unavailable, without an older or live-data substitute.
3. Add period/filter controls only where supported by the data contract, and explain absolute percentage-point changes if a comparison is approved.
4. Add source/contributor drill-down with correct historical/current labeling and independent viewer authorization.

Acceptance: coverage views preserve one approved definition, no unsupported filters or invented history, and unavailable coverage remains clearly unavailable.

### C4 — Verification

Test eligible/excluded populations, category transitions, zero denominator, rounding, source versions, capture consistency, all-project/empty-project capture, daily uniqueness, concurrent scheduling, idempotent retries, per-project failures, real retry timestamps, absence of live widget fallback, failure/gap states, retained-history boundaries, dimensional filtering if approved, authorization, view compatibility and drill-down reconciliation. Add frontend tests for saved current/period values, freshness and unavailable history once those choices are confirmed.

## 3. Test Case Health States

### Confirmed scope and interaction

- Evaluate scenarios belonging to project test cases with `automationTestCoverage = auto`. This metric derives execution health; it does not qualify or update the automation coverage category.
- Display state counts first, for example “Healthy: 10 scenarios,” “Flaky: 5 scenarios,” “Failing: 3 scenarios,” “Unknown: 2 scenarios.” Counts represent scenarios, not execution attempts.
- Clicking a state opens a searchable, paginated list of scenarios in that state. Each row shows scenario identity/title, a brief recent-result strip, and sample count/last execution time.
- Each result displays a compact test-run name and execution/build number. Passed outcomes use success tokens; failed outcomes use destructive tokens. Include explicit status labels/icons or accessible names so color is not the only cue.
- Each result links to its exact Testsaurus test-run build execution, not the run's current execution. Link to the external build where a saved execution-level URL is available and authorized.
- The recent-history window is configurable, with initial/default value 10. Persist a validated positive integer `historyWindowSize` in metric config; do not hardcode ten in query, classifier or presentation. All summary/detail reads use the same effective window. Allowed maximum remains to be defined.
- Recency is configurable with default `recencyDays = 30`. Use one evaluated-at instant for summary/details and filter finished execution times to the preceding 30-day window before selecting the latest qualifying results. The provider must not fill missing slots with older results. Validate configured positive integer limits during implementation.
- For each scenario, select up to the configured window of qualifying automated execution results across project test runs, newest first. A run where the scenario is absent consumes no slot. Passed/failed/error results qualify; skipped/not-executed/other do not. Use one final recorded scenario outcome per execution, not each retry attempt.
- `passRate = passedCount / (passedCount + failedCount + errorCount) * 100`. Error is non-passing but retains its original label in detail. No Error Rate outlier filtering applies to Health.
- With fewer than the configured window, calculate from available qualifying results and show the actual sample count. No minimum of 10 is required. No qualifying result within the recency window means Unknown, including never-run and all-skipped scenarios.
- Display excluded activity separately with labels/counts so skipped runs remain visible without consuming the qualifying window or changing the pass-rate denominator.
- Use normal executable scenarios and outline row children as separate counted units. Structural outline parents contribute no extra scenario. Map history using project-scoped source identity plus row reference/version as needed; `testCaseId` alone cannot distinguish outline rows. Do not merge unrelated rows after example reordering or changed identities.

### Confirmed classification

The user confirmed these non-overlapping pass-percentage bands over the configured recent window:

| State | Rule |
| --- | --- |
| Healthy | Pass rate ≥90%. |
| Flaky | Pass rate ≥50% and <90%. |
| Failing | Pass rate <50%, including 0%. |
| Unknown | No qualifying automated result within the configured recency window (default 30 days). |

There is no separate lowest/critical state. Compare unrounded percentages to boundaries; round only for display. With 10 counted results, 9–10 passed is Healthy, 5–8 passed is Flaky, and 0–4 passed is Failing. With three qualifying results, three passes is Healthy and two passes is Flaky; show “3/3 passed” or “2/3 passed” to make the evidence size visible.

Unknown now explicitly includes no qualifying results in the 30-day window. Distinguish never-run, only excluded outcomes, and no recent qualifying outcomes with reason codes when retained evidence permits. Do not infer that older/missing history proves a passing or failing state.

Here “Flaky” is the user's proposed pass-rate band; alternation/transition detection is not an additional requirement unless separately approved. Keep original recent outcomes visible so users can inspect the evidence.

### Decisions still required

| Decision | Needed definition |
| --- | --- |
| Population details | Auto coverage is confirmed; whether to additionally require active/non-embedded cases, and how to enumerate never-run scenarios, remains to be decided. Do not silently inherit Coverage's source-record population. |
| Execution eligibility refinements | Automated outcomes, per-scenario last N and final retry outcome are confirmed. Define terminal/partial execution eligibility and handling of missing completion timestamps. |
| Configuration bounds | Default window 10 and recency 30 days are confirmed/configurable; choose maximum values and validation bounds. |
| Classification | Bands are confirmed above. Keep classification separate from latest outcome; do not add alternation or latest-failure override to approved pass-rate rules. |
| Excluded activity presentation | Denominator is confirmed. Define the separate skipped/not-executed/other activity summary without replacing qualifying chips or confusing its counts with the sample count. |
| Identity continuity | Policy for changed source refs, reordered/edited outline examples, missing legacy identity, and deleted/retained results. Ambiguous identity means insufficient evidence, not fabricated continuity. |
| Time/filter behavior | Recent/current health versus an as-of date/selected period, available historical dimensions, and whether health history needs persisted evaluations. Snapshot rules for Error Rate/Coverage do not automatically apply here. |

### H1 — Scenario history and classification foundation

Files: a focused health domain service/module, existing test-run identity/history helpers, shared dashboard contracts, service/query tests.

1. Define a scenario health result with project/source/scenario identity, derived state, reason code, latest outcome, observed sample count, last execution time, classification version and bounded recent evidence.
2. Implement a reusable history selector over retained execution/item results after the eligibility/identity rules are approved. Return stable execution/item IDs, saved scenario identity/title, run name, execution index, finished time and original outcome. No IQR filtering inherited from Error Rate.
3. Implement pure classification from the selected evidence using the approved rules. Keep this function separate from query, presentation, coverage qualifications and persistence writes.
4. Include the approved auto-case scenario population with no qualifying recent results as Unknown; fewer than N results is classified from those results and labeled with its sample count. Do not omit never-run scenarios merely because there is no joined history. Source-outline expansion for never-run rows must follow established identity/parser rules.
5. Obtain scenario population, state counts and detail evidence from a consistent evaluation context/read. Return evaluated-at and rule/version/filter identity so summary counts and state drill-down do not silently use different policies. If results change between requests, refresh or disclose changes rather than falsely promising immutable history.

Acceptance: each eligible scenario has exactly one state; counts reconcile with the scenario population; outline rows are independent; missing or ambiguous evidence stays explicit; no coverage-category writes.

### H2 — Authorized summary and detail readers

1. Add scoped summary counts and a paginated detail reader accepting state/search and approved filters, plus a bounded scenario-history reader where needed.
2. Require `READ_TEST_CASES` and `READ_TEST_RUNS` using all-scope checks before queries, including membership/API-key project restrictions. Dashboard sharing never substitutes the owner's data permissions.
3. Batch recent evidence for detail-page rows rather than issuing ten requests per scenario. Bound page size and use stable ordering. Profile set-based/windowed queries and indexes against realistic execution history before adding precomputation.
4. Return exact internal build navigation identity (`runId`, `executionId`, `executionIndex`, item/row identity) and optional execution-level external build URL. The existing run UI selects builds with `?build=<executionIndex>`; use explicit historical build selection even for the currently latest build so the link stays stable.
5. Missing/deleted live detail yields a disabled link and explanation; incomplete/archived history is not treated as success. Avoid substituting `currentExecutionId` for the recorded execution.

Acceptance: state selection/search works at project scale; evidence navigation opens the represented build; denied callers never receive result data.

### H3 — Widget summary and brief scenario details

1. Register `test_case_health_states` with category summary views (number per named state, pie/donut/bar/table where compatible) and a scenario-detail drill-down. Detail/history strips are metric-specific drill-down components, not changes to the generic dashboard grid.
2. Summary counts are clickable/focusable with clear state labels. Zero states remain visible; loading, unavailable and empty population are distinct.
3. Scenario rows show a compact chronological strip of at most the approved window size of qualifying results, bounded by recency. A result chip combines status icon/label, short run name and build number; tooltip/accessibility text includes full name, original outcome and date. Use `DESIGN.md` semantic success/destructive tokens, not raw red/green classes; errors retain a distinct label. Show excluded activity separately, without changing the qualifying strip or sample count.
4. Keyboard/touch interactions support opening exact build details without relying on hover or color. Avoid exposing error logs in every row; link to failure detail for full evidence.
5. Show classification separately from latest outcome, plus “n of 10 observations” when the approved window is 10, last execution time and insufficient/old-history reasons.

Acceptance: users identify scenario states without opening individual runs, inspect brief recent evidence, and navigate to the matching execution build.

### H4 — Verification

Test classification boundaries, no latest-failure override, fewer-than-N samples, 30-day cutoff and configurable recency, filtering before last-N selection, all-excluded histories as Unknown, error in the denominator, final retry outcome once per execution, scenario-absent runs consuming no slots, excluded activity presentation, cross-run scenario matching, outline parent exclusion, edited/missing identities, archived results, count/detail consistency, pagination/search, all-scope authorization, exact historical build links and accessible status colors/labels. Verify the health metric never updates `automationTestCoverage`.

## 4. Failure Trends

### Confirmed product contract

- Failure Trends is independent of the specially treated Error Rate metric. Do not use its snapshots, daily calculation, reporting selection settings, rolling 90-day window, result cap, or IQR outlier filtering.
- Source: qualifying automated scenario execution results in the selected period. Reuse scenario identity, outcome eligibility and exact-build evidence helpers from Health, not Health's last-N selection/classification as the trend calculation.
- Default period is the last 30 days; users can select another period. Include all qualifying results in the period, without a last-10 cap per scenario.
- Count one final recorded scenario outcome per execution, not every retry attempt. Qualified outcomes: passed, failed, error. Exclude skipped/other/not-executed from the percentage; retain original outcome labels and separate failed/error counts.
- `failurePercentage = (failedCount + errorCount) / (passedCount + failedCount + errorCount) * 100`.
- **Failure trend over time** widget: daily failed and errored scenario-result counts and failure percentage; line, bar and table views.
- **Recurring failure ranking** widget: scenarios with at least two failed or errored executions in the selected period, ranked by failure count or failure percentage; bar and table views.
- Each ranked row shows scenario identity/title, failure count, qualifying execution count, failure percentage, latest failure time and current Health State. Show sample size prominently; do not imply equal confidence for 2/2 and 100/100 failures.
- Clicking a day/point or scenario opens its contributing results with exact run/build links. A ranking rate must reconcile with the evidence returned for the selected period.
- Days with no qualifying results have zero observed counts but unavailable/null percentage, displayed as “No data,” not 0% failures. Do not carry forward a previous rate.
- Health State in a ranking row remains the current Health evaluation (default last 10 qualifying observations within 30 days), not a classification recomputed from the ranking period. Label it current; past-period ranking and current Health may differ legitimately.

### Remaining details to specify

| Decision | Needed definition |
| --- | --- |
| Scenario population | Whether history includes all automated scenarios or only those currently marked auto. Health's auto-only source population must not be inherited implicitly. |
| Date/bucket semantics | Recommend finished execution time with UTC `[from, to)` bounds and UTC day buckets; finalize timezone/date-control behavior and terminal/partial execution eligibility. |
| Ranking tie-breaks | Define stable failure-count/rate sorting and pagination; recurrence requires at least two failure observations, not an invented minimum execution count. |
| Historical dimensions | Available suite/branch/tag/environment evidence and selected filter meaning. Use execution-time metadata; unavailable dimensions are not advertised. |
| Identity/history completeness | Reuse approved scenario continuity and retention policies; report missing/archived/ambiguous evidence rather than fabricated history. |

### F1 — Shared execution evidence and aggregation

Files: reusable scenario history query helpers/domain service; dedicated failure-trend provider/service; shared result contracts and tests.

1. Factor authorized project-scoped execution evidence selection and scenario identity into shared domain helpers consumed by both Health and Failure Trends. Keep selection policies separate: Health applies recency then last N; Trends applies selected period and uses all results.
2. Aggregate per-day passed/failed/error counts and nullable percentage. Include counts with each rate so chart and table adapters display identical values. Preserve original outcomes for evidence queries.
3. Aggregate per-scenario period totals, apply recurrence ≥2 failed/error executions, and calculate rankings from full period totals before pagination. No outlier filtering or Error Rate selection dependency.
4. Attach the current Health classification only when the scenario belongs to Health's approved population and evidence can be evaluated. For scenarios outside it, show “Health not applicable,” not Unknown/no-run. Keep ranking totals independent from that enrichment.
5. Support consistent query context, evaluated-at, period and filter/version metadata across summary/ranking/detail. Bound selectable range/page sizes and profile set-based queries before introducing new capture jobs or infrastructure.

Acceptance: period aggregates and ranking totals reconcile with qualifying final outcomes, scenario outline parents are excluded, result history is not truncated at ten, and no Error Rate source/policy is used.

### F2 — Authorized reads and metric registration

1. Add trend, paginated recurrence-ranking and contributing-result readers in the relevant execution-analytics module. Require all relevant `READ_TEST_CASES` and `READ_TEST_RUNS` scopes before querying; enforce project membership/API-key restrictions.
2. Register proposed keys `failure_trend_over_time` and `recurring_failure_ranking`. Publish supported period/filter schemas, result/view compatibility and drill-down capabilities through the existing catalog.
3. Trend returns a canonical time series with bucket timestamps, counts and null-safe percentage; table/bar/line adapters never recalculate a different formula. Ranking returns a typed paginated table and bounded bar projection with explicit population/ordering.
4. Contributor reads retain period/scenario/bucket filters and exact execution/item identities. Link to recorded internal build selection and saved external execution URL where available; handle deleted/archived detail gracefully.

Acceptance: forbidden scopes/projects cannot access data; view changes preserve count/rate meaning; full ranking pagination does not change percentages or recurrence eligibility.

### F3 — Widgets and validation

1. Add period selection and count-versus-percentage display options as declared presentation settings. Show failed/error breakdown, sample sizes and metric identity. Do not label this widget Error Rate.
2. Add recurrence count/rate sort controls, brief scenario evidence drill-down, current-Health labels, exact build links, independent empty/error states and missing-day gaps.
3. Test default/custom periods, formula/zero denominator, recurrence at one versus two failures, failed+error combination, no last-N cap, final retry counting, scenario absence/outline identity, stable rankings/pagination, current Health versus historical period, missing/archived evidence, scope checks and drill-down reconciliation.
4. Add regression checks showing that changes to Error Rate reporting selections/outlier behavior do not change this metric's eligible population or calculation.

Acceptance: users can identify worsening days and recurring scenarios, see evidence/sample sizes, and navigate to exact failures; Error Rate's special behavior remains isolated.

## 5. Test Execution Summary

### Confirmed product contract

- Default population is all automated test runs in the dashboard's project. Optional per-widget filtering selects one or more specific automated test runs in that project.
- Use an explicit population mode (`all_automated` or `selected_runs`) with validated numeric `testRunIds` for selected mode. Selected mode requires at least one ID; never treat an empty/invalid selection as permission to query all project runs. All mode does not store a frozen list of run IDs and includes newly created eligible runs.
- Persist the selection in the widget's metric config, not shared project settings. Multiple widgets can summarize different run selections independently. Error Rate reporting selections do not influence this metric.
- Default period is last 30 days, selectable in either population mode. Use execution history directly and shared execution-evidence helpers with Failure Trends; no Error Rate snapshot/formula/outlier policy.
- Finalized summary initially includes completed automated executions in the selected period. Each distinct build execution counts once, including repeated executions of the same test-run definition. Label “Total executions,” not an ambiguous count of run definitions.
- Count one final recorded outcome per executable scenario per execution, not separate retry attempts. Count regular scenarios and outline row children; structural outline parents contribute zero.
- Total scenario results includes all outcome categories below, including not-executed membership. Label it “Total scenario results (including not executed)” rather than implying every item ran.
- Running or incomplete executions are shown separately from finalized totals and distribution; they must not masquerade as completed scenario results.

| Summary value | Meaning |
| --- | --- |
| Total executions | Distinct completed automated build executions matching project, period and optional run selection. |
| Total scenario results | Executable scenario items across those executions, including all listed statuses. |
| Passed | Passed items. |
| Failed | Failed items. |
| Errored | Error items, distinct from failed. |
| Skipped | Skipped items. |
| Not executed | Included executable scenario items whose outcome is not-executed. |
| Other | Other recorded outcomes; unknown legacy outcome values are flagged explicitly rather than dropped. |

### Views and interaction

- Number views expose execution total and named outcome counts; all numbers are fields of the same summary, not independent formulas.
- Stacked bar/donut views display scenario-outcome distribution. Stack is a bar presentation option; do not mix execution count into a scenario distribution.
- Table view lists contributing run name/build, completion time and per-outcome counts, with pagination and stable ordering.
- Clicking an outcome count opens matching scenario results in the same project/period/run population. Clicking an execution opens its exact internal build and saved external build URL where available.
- No matching executions is an empty-period state. A matching execution with zero executable items is a real execution count and zero scenario total. A failed read is unavailable, not zero. Deleted/missing selected runs require visible configuration recovery and must not expand the selection to all runs.

### Remaining implementation refinements

| Decision | Detail |
| --- | --- |
| Date semantics | Recommend completed `finishedAt` with UTC `[from, to)` boundaries, consistent with Failure Trends. Define missing completion-time handling before implementation. |
| Incomplete activity | Define separate running/partial/failed-dispatch execution states and their period timestamp policy; they are excluded from finalized outcome totals. |
| Selection limits/lifecycle | Bound selected IDs, reuse paginated automated-run discovery, and define deleted-run/filter recovery. Personal backup exclusion remains as defined in the dashboard plan. |
| Additional dimensions | Only enable suite/branch/tag/environment filters when their execution-time meaning/source is approved. |

### S1 — Summary functions and authorized reads

1. Add a reusable population resolver validating selected runs belong to the route project and are automated; reject duplicates, foreign IDs and invalid mode/selection combinations. No use of Error Rate selection settings.
2. Aggregate completed execution count separately from scenario-item counts so joins do not multiply builds. Include zero-item executions. Count only executable leaves and final recorded outcomes.
3. Return a canonical summary with explicit execution/scenario counting units, original outcome counts, selected period/population, evaluated-at/completeness, and available execution table metadata. Totals must reconcile with category counts.
4. Add bounded paginated execution and scenario-result reads retaining period/selected-run/outcome filters. Reuse exact execution/item navigation and scenario identity helpers; avoid one request per execution or per item.
5. Require `READ_TEST_RUNS` plus `READ_TEST_CASES` for scenario-level summary/detail, using all-scope checks and current membership/API-key project restrictions. Selection cannot authorize an otherwise forbidden project.

Acceptance: all-versus-selected modes produce the expected population; distinct execution totals and outcome totals reconcile; incomplete activity remains separate; query/render code never reads Error Rate reporting configuration.

### S2 — Provider, views and validation

1. Register proposed key `test_execution_summary` with period/population schemas, supported named scalar fields, category distribution and execution-table variants. Publish compatible number/bar/donut/table choices through the catalog.
2. Extend widget configuration with all-automated versus selected-runs controls and server-backed run search. Save each widget's selection independently; include a clear population label in each view.
3. Build count click-through and exact-build table links. Preserve active filters across navigation and make empty/unavailable/configuration-invalid states distinct.
4. Test all project runs/default inclusion of new runs, one/multiple selected runs, invalid/empty/deleted selections, default/custom periods, repeated builds, final retry counting, outline parent exclusion, all statuses, zero-item executions, incomplete separation, count/category reconciliation, permissions and drill-down consistency.

Acceptance: the same dashboard can show project-wide and selected-run summaries without interfering with each other or Error Rate; views preserve identical totals and population.

## Integration into the dashboard delivery

- Error Rate E1 can proceed independently of dashboard editing infrastructure once implementation is authorized. E2 consumes the dashboard registries and views; E3 validates both layers.
- C1 uses the confirmed coverage formula/population and feeds the daily snapshot job/table in C2; snapshot reads precede C3. Coordinate approved automation-qualification writes, if chosen, before capture. Test Case Health States is not a coverage prerequisite. Existing automation distribution remains a separately named inventory metric and is not a live-data substitute for Test Coverage.
- Add dependency tasks to the parent implementation phases rather than enabling empty widget handlers. A widget is not complete until its prerequisite source/read function is complete.
- Health H1/H2 supply H3 using confirmed bands, denominator, last-N and recency rules; remaining identity/eligibility/filter decisions precede implementation. Health uses execution evidence independently of the separate automation-qualification function and the snapshot-based Error Rate/Coverage providers.
- Failure Trends F1/F2 supply F3. Share execution evidence/identity helpers with Health, but separate population/window policies and leave Error Rate's snapshot pipeline untouched.
- Execution Summary S1 supplies S2; it shares execution evidence/identity helpers with Failure Trends while owning its widget run-selection schema and completed execution/outcome counting. No dependency on Error Rate reporting settings.
- This plan separates confirmed Error Rate/Coverage decisions from remaining implementation choices and pending Health rules. No other ticket metric calculation is approved by analogy.
