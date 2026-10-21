# Project dashboards — Parts 1–5

Implemented for issue #109 on `issue/109-testsaurus-dashboard`.

## Using the shell

The project sidebar’s Dashboard item opens `/projects/[projectId]/dashboard` in both expanded and collapsed navigation. The overview remains the project landing page and retains the existing reports. The new shell supports an empty project default, up to 20 named private dashboards per user/project, remembered selection, independent copies, rename through Edit, Save/Cancel, reset, and deletion with default fallback.

The production catalog includes Error Rate, Test Coverage, Test Case Health, Failure Trend Over Time, Recurring Failures, and Pie Chart, with scopes and views documented below. No sample metric values appear in production. Existing saved defaults stay unchanged; new project defaults and explicit Restore starter layout include released starter metrics. Pie Chart is available in the catalog but excluded from automatic starters. An authorized admin can add permitted metrics to an existing default or restore the starter. Private dashboards can add permitted metrics independently.

Shared-default editing requires `MANAGE_PROJECT_DASHBOARDS`. A new built-in **Dashboard Admin** role contains only that scope; explicitly assign it alongside the appropriate content role. Existing Member/Tester roles are not silently granted management permission. Super-admin JWT access follows the existing policy; API keys always honor their embedded project restrictions and scopes. Admin status does not expose another user's private dashboards.

## Architecture and storage

- `shared/src/dashboard.ts`: identities, versioned metric/view configuration, canonical result variants, capabilities, catalog, responsive layouts, and limits.
- `backend/src/dashboards/dashboard-access.policy.ts`: current membership, API-key restrictions, private ownership, shared editing, and all-required metric scopes. Future viewer grants extend this policy; no sharing tables or UI are installed.
- `dashboards.service.ts`: transactional lifecycle and remembered selection. Writes lock the owning project row, including initial default creation and quantity checks. Revision conflicts return HTTP 409 without overwriting a newer dashboard.
- `dashboard.entity.ts`: numeric dashboard/project/user IDs, UUID widget identities, one project default via a partial unique index, owner-scoped normalized personal names, and preference cascades. Widgets are stored as one JSONB collection on their dashboard rather than separate rows, so Save replaces the collection atomically and widget identities cannot resolve to another dashboard's records. This is a deliberate storage refinement of the planned dashboard/widget/preference entities.
- `widget.registry.ts`: explicit metric registration, permission-filtered catalog, config validation before querying, four-worker batch execution, per-widget errors, query deduplication independent of view, and no hidden-widget fetch. Metric definitions supply their own project-reference/config checks as each metric ships.
- `widget-validation.ts`: provider-independent shape and responsive grid bounds. Unknown/forbidden saved widgets can stay unchanged or be removed; they cannot be newly added or reconfigured.
- `dashboard-backup.ts`: only shared configuration is exported. Restore generates fresh dashboard/widget identities, remaps known folder/tag/run references, reports missing references and unknown metrics/versions, and retains recoverable configuration. Older backups receive the currently released starter layout. Private dashboards and preferences are excluded; existing private dashboards are not overwritten. Default restore is audited and retains the existing restore permission.
- Frontend `dashboard/`: isolated edit drafts, explicit save/discard/stay switching, conflict recovery, pointer and keyboard move/size controls, collision settlement, 12/6/1-column layouts, independent widget results, and abort/obsolete-response protection. The workspace remounts across project/user changes. View renderers and metric config editors have separate extension registries; metric slices install implementations without changing dashboard persistence or layout.

The reversible migration is `1761400000000-CreateDashboards.ts` and is registered in the standard database configuration. Normal backend startup applies pending migrations through the existing migration runner.

## API

All paths are under `/api/v1/projects/:projectId`, authenticated through the existing JWT/API-key flow and wrapped in `{ data, meta }`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/dashboards` | Shared default plus caller-owned dashboards and selected ID |
| POST | `/dashboards` | `{ name, sourceDashboardId? }`; copy omissions are reported |
| GET | `/dashboards/:dashboardId` | Same-project accessible definition with capabilities |
| PUT | `/dashboards/:dashboardId` | Atomic `{ expectedRevision, name, widgets }` save |
| DELETE | `/dashboards/:dashboardId?expectedRevision=N` | Owner-only personal delete; shared deletion refused |
| POST | `/dashboards/:dashboardId/reset` | Revision-checked reset: personal copies current default, shared restores starter |
| PUT | `/dashboard-preference` | `{ dashboardId }`; accessibility checked before saving |
| GET | `/dashboard/widget-catalog` | Permitted implemented metrics, including Pie Chart |
| POST | `/dashboard/widgets/data` | `{ widgets }`, maximum 30, per-ID results; malformed envelopes return 400 |

## Verification

Issue #159 adds backend/shared Pie Chart support. Its focused dashboard/search suite passes 96 tests, including PostgreSQL filter semantics, snapshot consistency, save/copy/reset, and backup compatibility. Shared build, backend typecheck, and backend build pass. Frontend segment editing/rendering is implemented in #160 (see below).

Focused tests cover membership revocation, API-key allowlists/scopes, private ownership, shared management permissions, catalog filtering, batch isolation/deduplication, restricted config preservation, backup export/old archives/reference remapping, multiple dashboard selection, draft cancel/conflict/switch choices, repeated widget instances, and breakpoint independence/collision handling.

The opt-in `dashboards.persistence.spec.ts` uses a dedicated disposable PostgreSQL container on `127.0.0.1:35439`, database `dashboard_test`, and runs only with `DASHBOARD_TEST_POSTGRES=1`. Never point this fixture at an application database. It verifies default creation concurrency, name/quantity constraints, route ownership, stale saves, audit writes, atomic widget collection saves, independent copies, reset, selection/delete fallback, cascade rules, and migration up/down. Test schemas avoid Vitest's different decorator metadata inference; compiled production entity metadata is validated separately.

Backend/frontend/shared typechecks, backend build, and frontend webpack production build passed. The normal Turbopack build could not complete in this environment because its local worker port was denied. The webpack build reports existing shared-package export warnings in unrelated application areas. The configured frontend lint command (`next lint`) is incompatible with the installed Next.js version. The MCP workspace typecheck exhausted the default heap and its increased-heap retry was stopped after stalling. No deployment or browser E2E run is claimed.

Part 1 was committed separately. The verification notes above describe its original release boundary; Parts 2–4 are documented below.

## Part 2 — Error Rate

The calculation routines, IQR filtering, 90-day lookback, at-most-30 retained results per selected run, weighted item counts, four-decimal storage, 00:10 UTC schedule, and 396-day cleanup are unchanged. The existing current-report response adds `snapshotId` and deterministic timestamp/ID ordering; legacy `failureRate` names and reporting resource paths remain compatible. The product label is Error Rate, including the retained overview card.

`AutomationReportingReader` owns saved-snapshot history and evidence reads; it never recalculates from raw test-run items. The metric adapter registers the provider/catalog and returns one compound `automation_report` containing the saved latest report and history. Views adapt that canonical history to number/table/time-series presentation without changing the query or averaging overlapping snapshots.

| Method | Path under `/api/v1/projects/:projectId` | Behavior |
| --- | --- | --- |
| GET | `/automation-failure-rate/history?from=UTC_ISO&to=UTC_ISO` | Inclusive `from`, exclusive `to`, oldest-first timestamp/ID order, latest in period plus latest overall, gaps and retention/current-context metadata |
| GET | `/automation-failure-rate/snapshots/:snapshotId/contributors?page=1&limit=20` | Snapshot ownership, saved contributor counts, aggregate reconciliation, optional exact live-build navigation |

Both require the existing `READ_TEST_RUNS` guard and project/API-key restrictions. Periods are at most 396 days; an individual history read is limited to 2,000 points and rejects larger results with a request to narrow the range. Contributor pages contain at most 100 rows. Snapshot identity is numeric.

The number view always uses the latest saved project calculation (`latestOverall`), independently of the selected period, including null. It never substitutes an older numeric calculation. Period controls apply only to line/bar/table views, which use in-period points. Current selection/status metadata stays separate from saved historical selected-run counts. Multiple calculations on the same UTC day are retained; equal timestamps are ordered by snapshot ID. Missing UTC dates add null chart gaps and explicit unavailable table rows, never zero points. Each real point retains its snapshot ID and saved counts for exact evidence navigation.

Saved widget config is `{ period: { kind: 'last_days', days: 30 } }`, or `{ period: { kind: 'custom', from: '...Z', to: '...Z' } }`. Users choose a saved default period in widget settings during Edit mode; Number ignores it. Refresh reads saved calculations; it does not run the daily job. Separate widgets retain independent periods/views.

Evidence keeps saved run names, build numbers, timestamps, counts, and rates after live-run deletion. A same-project live lookup only controls navigation to `?build=<executionIndex>` and optional safe GitHub links. Incomplete contributor evidence is labeled separately; it does not replace or manufacture the saved metric value. No new snapshot table, migration, calculation endpoint, or scheduler is introduced.

Part 2 validation adds calculation and scheduler regression tests, saved-read boundary/null/gap/retention/ownership tests, provider scope/query-deduplication tests, PostgreSQL history and contributor checks, released-starter permissions/preservation, and UI value/chart/evidence/temporary-period/lifecycle tests. Run the two opt-in PostgreSQL suites separately against the dedicated disposable fixture; each rebuilds its own fixture schema. Backend/frontend/shared typechecks and backend/frontend webpack builds are checked for this slice. The previously documented lint/MCP/Turbopack limits remain outside this change, and the webpack build still reports the existing shared-package export warnings. No full browser E2E or deployment is claimed.

## Mouse grid editing

In Edit mode, drag the widget's header or its bottom-right resize handle. Live previews snap to uniform grid blocks, show dimensions and position, and settle collisions without overlap. Only release updates the draft; Escape or pointer cancellation restores the original layout. Save persists the draft and Cancel restores the saved dashboard. Read mode has no positioning handles.

Rows are fixed at 72 pixels with 16-pixel gaps; column width follows the measured dashboard container. Desktop/tablet/mobile retain independent 12/6/1-column layouts. Pointer offsets are relative to the grid so page or container scrolling is accounted for. Restricted/unavailable widgets act as fixed obstacles and retain unchanged configuration. Widgets display their data in a scrollable body rather than expanding grid rows.

The Configure button opens widget settings for title/view/metric configuration, show/hide/remove, and keyboard-accessible Column/Row/Width/Height controls. Keeping those controls outside the grid card leaves the visual size under the user's control. Tests cover live preview/release, snapping, collision settlement, cancel, restricted obstacles, read-mode handles, and saved/reloaded positions and sizes.

## Dashboard page and sidebar controls

The page title is `<project name> Dashboards`, followed by the selected dashboard's name and shared/private status. Dashboard selection and New/Copy/Edit/Delete actions live under Dashboard in the project sidebar. Its options start collapsed and can be revealed with the chevron beside the Dashboard link. Collapsed navigation provides the same choices and actions in a compact menu. The main dashboard has no Project overview button or management/selection toolbar; editing-only Save/Cancel/widget controls remain available while editing.

`DashboardSidebarProvider` holds transient presentation nodes, with separate read and publish contexts. The dashboard page still owns lifecycle state, permission capabilities, modals, and dirty-switch recovery. Sidebar content is scoped to the current project and authenticated user and is cleared when its owning page unmounts; an obsolete owner cannot clear another session's controls. No private dashboard list or callbacks are persisted in browser storage. Project names are read through the existing accessible-project list, without adding a folder-read permission requirement.

## Test Coverage (Part 3)

`CoverageReportingService` captures one project summary at 01:00 UTC each day, after the existing 00:20 UTC automation health-check schedule. A project row lock and unique `(projectId, captureDate)` key make retries and concurrent jobs idempotent; the first successful capture for a day is retained. The scheduler processes projects independently and records failed project IDs in its execution error so a later run can fill absent captures. There is no historical backfill or automatic pruning; snapshots are kept until a retention policy is approved. The schedule does not make a separate future automation-qualification function a prerequisite.

Definition version 1 counts each `test_cases` source record once when `status = active` and `isEmbedded = false`. Numerator is `automationTestCoverage = auto`; denominator includes all eligible categories, including skipped, other, and unrecognized legacy values. An outline is one source record. The daily snapshot stores all category counts, the auto/eligible counts, a percentage at four decimal places, calculation time, UTC capture date, and source/version. Zero eligible cases store a null percentage and `no_eligible_cases`. The existing project-overview statistic retains its legacy definition.

`test_coverage` requires `READ_TEST_CASES`. Its provider reads only saved snapshots of the widget's definition version within the configured UTC period, so later formula versions cannot silently join the same trend. Number, pie, and donut use the latest snapshot in that period; line and bar show saved percentage history; table shows saved counts and category breakdowns. Users set the period in widget settings during Edit mode. Missing days and periods before collection began remain explicit gaps. Historical case contributors, tag/suite/branch/environment filters, and live case drill-down are not offered because project-total snapshots do not store dated membership or dimension evidence.

## Test Case Health (Part 4)

`test_case_health_states` is a current derived metric requiring both `READ_TEST_CASES` and `READ_TEST_RUNS`. It does not update coverage categories or use Error Rate snapshots. The population is active, non-embedded cases whose coverage category is `auto`, expanded into normal scenarios or outline row children. Missing canonical references remain Unknown. An outline row's saved content must match its current expanded content before its history is reused, preventing reordered examples from borrowing another row's outcomes.

The default config examines up to 10 qualifying results per scenario from the last 30 days; the limits are 1–50 results and 1–365 days. The reader first restricts to completed/failed automated builds with a finish time, then selects the latest qualifying passed/failed/error item results per current scenario. Skipped, not-executed and other statuses do not affect the pass-rate denominator and are counted separately. Pass rates ≥90% are Healthy, ≥50% and <90% Flaky, below 50% Failing, and no qualifying recent result Unknown. The latest result never overrides the percentage band. Unknown reasons distinguish never-run, no-recent, only-excluded and missing-identity cases where retained results permit.

The widget offers bar, pie, donut and table summary views. Selecting a state opens a searchable, paginated scenario list with sample counts, recent outcome chips and links to `/projects/:projectId/test-runs/:runId?build=:executionIndex`. The separate detail endpoint is `GET /api/v1/projects/:projectId/dashboard/test-case-health/scenarios`; it checks both scopes before reading, accepts validated state/search/page/config/evaluation time, and returns the current summary alongside that page. Summary and detail use one repeatable-read evaluation per request; the dialog warns when counts change between requests. Health is current rather than a historical snapshot, so a changed case or retained build can alter a later view.

The query uses SQL window ranking after current scenario identity matching, and migration `1761600000000-IndexTestCaseHealthEvidence.ts` adds targeted case/execution indexes. The opt-in `HEALTH_TEST_POSTGRES=1` persistence spec requires only the dedicated disposable PostgreSQL fixture at `127.0.0.1:35441` (`health_test` database). It covers period and terminal filtering, project isolation, excluded statuses, and build ordering. Unit tests cover boundaries, short samples, outline population and all-scope catalog gating; the frontend test covers state navigation and exact build links. Realistic-history profiling and browser E2E remain part of integrated release review.

## Failure Trends (Part 5)

Two metrics are now registered: `failure_trend_over_time` (line/bar/table) and `recurring_failure_ranking` (bar/table). Both require `READ_TEST_CASES` and `READ_TEST_RUNS`. They read completed/failed automated build executions directly in the selected UTC `[from, to)` period, defaulting to the last 30 days and limited to 366 days. They use every final passed/failed/error scenario item in that period, regardless of current automation coverage category; skipped, not-executed and other statuses do not enter the denominator. This source does not read Error Rate snapshots, reporting selections, IQR-filtered calculations or Health's last-N window.

The daily trend stores no new snapshot. It returns UTC day buckets with passed, failed, error and qualifying counts; `failurePercentage = (failed + error) / (passed + failed + error) × 100`. A bucket with no qualifying result has zero observed counts and a null percentage. The widget can plot failure percentage or failed+error count, and the table shows both counts and percentage. Clicking a nonempty day opens paginated contributing items and exact build links.

Recurring ranking groups by case ID, canonical `tcRefId`, and an outline row-content fingerprint. A scenario needs at least two failed/error executions in the period. Ranking by failure count or percentage has stable count/rate and identity tie-breaks, then pagination; each row includes the full qualifying sample size, original failed/error split, latest failure time and separately labeled current Health State. A changed or inapplicable current Health identity is `not_applicable`, never interpreted as a historical Health result. Clicking a row opens all its selected-period passed/failed/error contributors with exact build and available HTTPS external links. Results lacking a reliable canonical reference are excluded and counted separately, while structural outline parents are never counted.

The authorized detail routes are `GET /api/v1/projects/:projectId/dashboard/failure-trends/ranking` and `/contributors`; both enforce current project/API-key access and both read scopes. `FailureTrendsService` runs set-based PostgreSQL aggregates and paginated reads in repeatable-read transactions. Shared terminal-build eligibility is in `scenario-execution-policy.ts` for use by Health and future execution metrics. The opt-in `FAILURE_TRENDS_TEST_POSTGRES=1` suite uses only a disposable `trends_test` database on `127.0.0.1:35442`. It verifies no last-ten cap, zero/null days, recurrence and sorting, outline parent exclusion, isolation and detail reconciliation. Realistic-history query profiling and browser E2E remain integrated release checks.

## Filter-based Pie Chart (#159)

`test_case_filter_pie`, version 1, is labeled **Pie Chart**, requires `READ_TEST_CASES`, and offers the `pie` view. It uses the existing catalog, widget data, and dashboard save endpoints, with no migration. The segment editor and chart UI are described in the #160 section below.

Configuration is `{ segments: [{ id, label, filter }] }` with 1–10 segments. IDs are unique, nonblank strings of at most 80 characters with no surrounding whitespace; retain them when renaming or reordering. Names must be nonblank and at most 80 characters. Shared exports in `shared/src/test-case-filter.ts` provide `TestCaseFilterValue` (the existing picker shape), `TestCaseFilter` (optional groups), `TestCaseFilterPieSegment`, and `TestCaseFilterPieConfig`.

Filters accept `q`, `status`, `priority`, `coverage`, `tags`, and `metadata: [{ key, value }]`. Enum groups and tags use OR within a group; groups and metadata pairs combine with AND. Tags match case-insensitively; metadata keys match exactly and values use case-insensitive substring matching. Keyword search retains the existing multi-field and fuzzy matching. Empty or omitted groups do not narrow results; `{}` counts every current test case in the route project, including draft, deprecated, embedded, and all coverage categories. Invalid shapes, unsupported enums, and unknown fields (including project overrides) are rejected before saving or querying.

The provider maps `coverage` to `automationTestCoverage` and executes only `buildSearchSql(...).countSql` for each segment in one repeatable-read transaction. It returns ordered `category_series` categories with segment IDs as keys, labels as names, and record counts as values. Zero matches produce zero. Counts are independent: overlapping records count once per matching segment; no deduplication or automatic Other category is applied.

The registry's internal `includeInStarter: false` option excludes this metric from new defaults, shared starter resets, and starter fallback for old backups. Existing metrics retain their starter behavior. Saved Pie Charts still survive save/copy, personal reset from a configured default, and backup round trips. Tag names and metadata text require no reference remapping.

`FILTER_PIE_TEST_POSTGRES=1` enables `test-case-filter-pie.persistence.spec.ts` against the same disposable `dashboard_test` fixture on `127.0.0.1:35439` used by `DASHBOARD_TEST_POSTGRES=1`. Tests cover single/combined filters, fuzzy search, duplicate tag/metadata matches, empty/zero counts, project isolation, and concurrent changes between segment reads. Never use an application database for these fixtures.

## Pie Chart editor and rendering (#160)

Add widget is available in the edit toolbar after choosing Edit dashboard. The page header contains dashboard selection and management controls. Selecting **Pie Chart** opens a configuration dialog with title **Pie Chart** and one **Segment 1**. The dialog uses the existing Radix dialog, field, input, and button components, a scrollable body, and a persistent action footer. Segment cards use automatic chart-token colors, a name field, a compact filter summary, expandable controls, and removal. Names allow 1–80 characters and the title allows 1–120; the editor supports 1–10 segments and keeps generated IDs stable through edits and removals. Adding a segment focuses its name; removing one focuses a neighboring segment.

`TestCaseFilterControls` extracts search text, enum pills, project tag suggestions, and metadata key/value suggestions from the existing explorer panel. It runs no search and has no Search/Clear actions; the explorer panel retains those actions through a wrapper. Each segment owns its own filters. The editor uses neutral, theme-aware filter selections, preserves saved tag names if project suggestions change, and uses the shared `TestCaseFilterValue` definition. Existing hook-based type imports remain valid through a re-export.

Closing configuration by Cancel, Escape, or the close button inserts nothing. **Add widget** inserts the complete configuration as one undoable operation in the dashboard draft. It enforces the same 30-widget limit, including hidden widgets. Widget settings expose the same segment editor and stage changes locally until **Apply changes**; incomplete names cannot replace the existing widget configuration. Standard chart-value options, geometry, visibility, and removal remain available. Dashboard Save persists the draft; Cancel discards it, and revision conflicts retain the draft.

The `category_series` adapter uses the existing `DistributionChart`, preserving configured order and showing segment names, counts, percentages, and the sum of counts. Zero-count segments stay in the legend. An all-zero result shows an empty state; a single matching segment renders a full circle. Ten automatic colors derive from existing chart tokens and theme foreground, without a color picker or charting dependency.

Verification: 102 focused frontend tests pass across dashboard creation/editing/cancellation, independent filters, validation, undo/redo, save/reload, visibility/removal, chart edge cases, and existing explorer/assignment flows. Backend dashboard/search regressions pass (81 tests; opt-in PostgreSQL tests were previously run for #159). Shared build, shared typecheck, and backend typecheck pass. Chrome component review used local fixture data at desktop and 375px mobile widths in both themes, including keyboard focus and Escape cancellation. This is component/browser verification, not a full authenticated deployment E2E run.

Workspace limits: frontend typechecking reports existing Auth0 type incompatibilities between the root and frontend Next.js installations in `src/lib/auth0.ts` and `src/proxy.ts`; no errors remain in the changed UI files. MCP typechecking exhausts its default heap; an 8 GiB retry was stopped after more than five minutes without a result. A broader frontend run passed 250 tests and surfaced eight ProjectTree fixture failures; all eight were reproduced against the committed baseline, outside the focused passing suites.
