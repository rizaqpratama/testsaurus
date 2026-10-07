# Customizable Project Dashboard — Merged Plan and Review

Date: 2026-10-07
Status: Reviewed proposal; dashboard customization is not implemented by this document.

## Purpose and source precedence

Combine the [REST-first dashboard brief](../../../dev-docs/testsauraus_rest_dashboard_codex_prompt.md) with the [automation reporting plan](2026-09-02-project-automation-error-rate-reporting.md). Deliver a customizable QA dashboard at `/projects/[projectId]`, with an admin-maintained project default, multiple named personal dashboards per user/project, and shared project automation reporting settings.

This document is the implementation entry point for the combined feature. The source documents remain historical context. Where they conflict, the decisions below apply. Preserve the current reporting behavior unless a separate product change explicitly replaces it.

The [dashboard architecture contract](../specs/2026-10-07-dashboard-architecture.md) defines module boundaries, independent metric/view registries, widget lifecycle, and the future same-project sharing extension. Its canonical view keys and data contracts supersede the original brief's chart-specific response shapes.

The [key metric widget addition plan](2026-10-07-key-metric-widget-additions.md) tracks ticket metrics individually, with prerequisite data functions before widget integration. Error Rate decisions are confirmed. Test Coverage uses daily persisted project summaries: auto cases divided by all active, non-embedded cases, with the latest snapshot in the selected period for number view. A separate automation-qualification function checks continued auto eligibility; its criteria and write policy remain pending. Test Case Health States is independent of that function.

## Repository review: what already exists

| Area | Evidence | Implication |
| --- | --- | --- |
| Project dashboard | `frontend/src/app/projects/[projectId]/page.tsx`, `frontend/src/components/projects/ProjectDashboard.tsx` | Extend the existing route; replace the fixed layout progressively. |
| Inventory, coverage, folders, runs | `backend/src/projects/projects.service.ts#getStats`, `shared/src/index.ts#ProjectStats` | Reuse underlying aggregates where appropriate; review each metric's meaning and scope. Existing stats are cached for five minutes. |
| Reporting settings and selection API | `backend/src/automation-reporting/automation-reporting.controller.ts`, `frontend/src/components/projects/ProjectAutomationReportingSettings.tsx` | Selection configuration already exists. Do not build a second selector in each widget. |
| Failure-rate report | `backend/src/automation-reporting/automation-reporting.service.ts#quality`, `shared/src/index.ts#AutomationFailureRate` | Reuse `GET /api/v1/projects/:projectId/automation-failure-rate` and its availability contract. |
| Daily reporting calculation | `automation-reporting.service.ts#calculateProject`, `automation-reporting-schedule-bootstrap.service.ts` | Snapshots, source rows, and a scheduled job already exist. Customization must not introduce another calculation pipeline. |
| Selection backup/restore | `backend/src/project-backups/project-backups.service.ts` | Preserve existing configuration export and run-ID remapping. Personal layouts need a separate policy. |
| Stack and identity | `frontend/package.json`, `backend/src/users/user.entity.ts`, `backend/src/projects/project.entity.ts` | NestJS/TypeORM APIs; numeric user/project IDs; shared contracts in `shared/`. ApexCharts is already installed. |
| Authorization | `backend/src/common/guards/project-scope.guard.ts` | Multiple decorator scopes mean ANY. Mixed-widget authorization must run per metric before queries execute. |

### Material difference from the old reporting plan

The September document proposed error-only reporting over the latest completed execution per selected run. The implementation now reports **Automation Failure Rate**:

- Numerator: `failed + error`.
- Denominator: `passed + failed + error`; excludes skipped, other, and not-executed items.
- Candidate executions: completed within the preceding 90 days, with nonzero denominator.
- Outliers: IQR filtering when at least four candidates exist, then at most 30 retained executions per selected run, newest first.
- Aggregation: weighted item counts across retained executions, not an average of percentages.
- Refresh: existing daily schedule, initially bootstrapped for 00:10 UTC.
- States: `not_configured`, `awaiting_refresh`, `no_eligible_results`, `ready`, `stale`; overdue means more than 26 hours since calculation, or settings changed after calculation.

The user confirmed that this metric's product name becomes **Error Rate**, while all existing calculation semantics above remain unchanged, including `failed + error`, the denominator, lookback, result cap, outlier filtering, and daily scheduling. “Failure Rate” above records the existing implementation terminology. Do not reinterpret Error Rate as error-only reporting or introduce a raw selected-period calculation.

## Product decisions and scope

1. Each project has exactly one shared **Project Default** dashboard maintained by authorized admins. Each user can create multiple named personal dashboards in that project and choose which one to display. No cross-project dashboards or additional shared dashboards in this release.
2. Project reporting selections remain shared settings. Personal widget edits cannot change them.
3. Predefined metrics and compatible views: number, pie, donut, bar, table, line. Users can switch each widget among the views declared by its metric. Metric data/calculation is independent from the selected view. No SQL builder, arbitrary formulas, GraphQL, or new infrastructure.
4. Explicit Edit, Save, Cancel, and Reset actions. Resetting a personal dashboard copies the current Project Default after local confirmation; it affects only that personal dashboard. Updating the shared default is a separately labeled admin action.
5. Drag/resize, add/remove/hide, rename, supported filters, and layout persistence are included. Edits remain local until Save; failed saves retain the draft.
6. Use existing UI components and ApexCharts. Evaluate `react-grid-layout` during implementation for installed React compatibility, responsive behavior, and accessible alternatives before pinning a version.
7. Real data only in production. Undefined metrics are deferred or explicitly unavailable; sample fixtures belong in tests and previews.
8. Existing useful dashboard sections remain available as widgets or in a clearly accessible project overview during rollout. Do not silently discard run summaries, recent activity, status/priority, tags, or workload.
9. Test Coverage requires a daily project-summary job and dedicated snapshot table using existing infrastructure. This is an explicitly authorized data prerequisite to the widget, an exception to the original brief's blanket exclusion of background precomputation. Widgets read saved summaries only, using existing lifecycle/automation columns and the confirmed formula in the metric addition plan. A separate function checks continued auto eligibility; Test Case Health States does not own coverage-classification changes.

### Dashboard ownership, selection, and administration

- The dashboard switcher lists Project Default and the current user's named personal dashboards for this project. Other users' personal dashboards are private, including from admins through normal dashboard APIs.
- New users see Project Default without creating a personal copy. Store each user's last selected dashboard per project on the server. This is a display preference, distinct from the shared project default.
- Users can create an empty personal dashboard or **Copy to my dashboards** from Project Default or one of their own dashboards. Copy generates new dashboard/widget IDs. Users can rename and delete their own dashboards; initial limit is 20 personal dashboards per user/project, enforced transactionally for create/copy.
- Project Default is a live shared dashboard: an admin save becomes visible to everyone displaying it on the next fetch. Personal copies are independent snapshots of layout/configuration and never overwritten by later default changes. All dashboards still display live metric data.
- Ordinary users view Project Default and copy it to customize; they cannot edit it in place. Admins get a clearly labeled **Edit project default** action, with a warning that Save changes the project view for other users. Personal edits and admin edits use separate drafts.
- Define a new project scope, `MANAGE_PROJECT_DASHBOARDS`, for creating/maintaining the shared default, including rename, widget configuration, and restoring the system starter layout. Use scope-based authorization, not a role-name string. Existing super-admin behavior applies. During implementation, identify canonical admin roles and explicitly grant this scope through the existing role/migration mechanisms; do not give it to all project members. Keep backend/frontend scope enums and relevant role/API-key scope pickers in sync.
- Admins can arrange only metrics they are permitted to configure. Every viewer's metric permissions are still evaluated separately: a default containing a run metric does not grant run access. Restricted widgets retain a visible permission state without data. No viewer-specific mutation of the shared layout occurs.
- A system factory creates the initial Project Default using the four implemented default metrics, independently of the first viewer's permissions. Creation is idempotent and safe under concurrent first visits. Admins can subsequently maintain it.
- Project Default cannot be deleted or converted to a personal dashboard. If a personal dashboard selected by the user is deleted, select Project Default atomically for that user's project preference. An invalid saved selection falls back to Project Default; losing project membership denies the whole request.
- Audit shared-default changes with actor, project, revision, and before/after configuration. Concurrent admin saves use the same revision conflict handling as personal saves.
- User-owned dashboards are private by default, with a central capability-based access policy prepared for future explicit viewer grants to members of the same project. Sharing UI/grant persistence are deferred; ownership remains stable when a dashboard is shared. See the architecture contract for membership, revocation, copy, and per-viewer metric access rules.

## Metric catalog and delivery boundaries

| Metric | First release | Meaning / source | Required scope |
| --- | --- | --- | --- |
| `test_case_count` | Default metric card | Count project test-case records, including draft, active, deprecated; label states record counting, not outline-row execution counting. | `READ_TEST_CASES` |
| `automation_status_distribution` | Default donut/bar | Non-deprecated test cases grouped by existing `automationTestCoverage` values. Use explicit groups, including unknown/other; do not imply execution pass rate. | `READ_TEST_CASES` |
| `automation_error_rate` | Default number; line/bar/table history | Existing daily reporting snapshot and unchanged formula above. Period selects saved calculations by calculation time; project-wide, no raw execution/date/run/tag recalculation. | `READ_TEST_RUNS` |
| `test_coverage` | Number/distribution/history after snapshot prerequisite | Daily saved auto count / all active non-embedded case records × 100. All automation categories remain in denominator; empty population is unavailable. Number uses latest in-period snapshot. | `READ_TEST_CASES` |
| `test_case_health_states` | Summary with scenario-detail drill-down after history prerequisite | Auto-case scenarios; counts, state lists, qualifying outcome strips and exact build links. Configurable last-N defaults to 10 within configurable recency default 30 days. Passed / (passed + failed + error); Healthy ≥90%, Flaky ≥50% and <90%, Failing <50%, Unknown with no qualifying recent result. One final outcome per automated execution; show short samples and excluded activity separately. | `READ_TEST_CASES` and `READ_TEST_RUNS` |
| `failure_trend_over_time` | Line/bar/table after execution analytics prerequisite | All qualifying automated scenario results in selected period (default 30 days); daily failed/error counts and (failed + error)/(passed + failed + error). No last-N cap, Error Rate snapshots or outlier filtering. | `READ_TEST_CASES` and `READ_TEST_RUNS` |
| `recurring_failure_ranking` | Bar/table with scenario drill-down | At least two failed/error executions in period; rank by count or percentage, show sample size/latest failure/current Health, and link exact builds. Population/dimensional refinements remain in the metric plan. | `READ_TEST_CASES` and `READ_TEST_RUNS` |
| `test_execution_summary` | Number/bar/donut/table after aggregation prerequisite | All project automated runs by default, optional one/multiple run selection per widget; default last 30 days. Distinct completed build total and executable scenario outcome counts, including skipped/not-executed/other. Incomplete activity separate; exact-build/result drill-down. Independent of Error Rate selections. | `READ_TEST_CASES` and `READ_TEST_RUNS` |
| `test_cases_by_folder` | Default bar/table | Count direct test-case records by folder, including nested folders and an Unfiled bucket; no descendant rollup. Label “Test Cases by Folder,” not module. | `READ_TEST_CASES` and `READ_FOLDERS` |
| Existing overview metrics | Preserve | Wrap existing counts/status/priority, recent runs/cases, tags, workload, and pass trend only after defining each source and required scopes. | Per metric, determined before enabling |
| `unmaintained_test_case_count` | Deferred | Define maintenance threshold, eligible statuses, and what event resets the clock. `updatedAt` alone is not an approved maintenance policy. | TBD |
| `coverage_gap_count` | Deferred | Define requirement/knowledge-to-test coverage and denominator. Manual automation status is not automatically a product coverage gap. | TBD |
| `upcoming_sprint_impact` | Deferred | Define sprint source, project mapping, impact calculation, permissions, and missing-integration behavior. | TBD |
| `top_failed_search_queries` | Deferred | Define failure signal, query telemetry/retention, aggregation, and visibility of potentially sensitive query text. | TBD |

The initial Project Default contains the original four ready metrics; add Test Coverage once its daily snapshot prerequisite is complete. Each viewer sees data only for permitted metrics; shared widgets outside their scopes show a restricted state. Personal creation/catalog choices contain only permitted metrics. “No data” and “Not permitted” are different from a numeric zero. An empty authorized catalog gets a helpful access state. Deferred metrics stay documented for later delivery and are excluded from the production add-widget picker.

For folder charts, cap plotted rows at 20, use stable ordering (count descending, folder ID tie-break), sum remaining records as “Other folders,” and expose a paginated table for the full breakdown. Confirm any preserved overview widget against its actual semantics: the current folder aggregate covers only direct cases in root folders, and the pass trend is ordered oldest to newest.

## Automation widget and contributor drill-down

- Display **Error Rate**, failed/error counts, denominator, contributing and selected run counts, and calculation timestamp. Existing `AutomationFailureRate`, `failureRate`, database tables, and API paths are legacy implementation identifiers; the product rename does not require changing calculation/storage. Implement the new dashboard metric as `automation_error_rate` with an adapter over the existing contract. If public fields/routes are renamed later, use an explicit compatible migration rather than breaking existing consumers.
- Show the existing availability state and explanation. `not_configured` links to reporting settings when allowed; `awaiting_refresh` explains daily calculation; `no_eligible_results` explains eligibility; `stale` labels the displayed historical value visibly.
- A widget Refresh re-fetches the report; it does not trigger recalculation. Selection changes retain existing stale/awaiting-refresh behavior.
- Display a concise methodology explanation (90-day window, up to 30 retained results per run, outlier filtering, excluded statuses). Renaming the card must not hide its metric identity or formula.
- Add a paginated contributor endpoint backed by existing snapshot source rows:
  `GET /api/v1/projects/:projectId/automation-failure-rate/snapshots/:snapshotId/contributors`.
- Extend the existing report with an additive `snapshotId: number | null`, matching the existing snapshot entity's numeric ID. Bind drill-down to that snapshot so the card and rows cannot drift between daily refreshes.
- Scope is `READ_TEST_RUNS`; verify snapshot ownership in the route project and current access before returning sources. Return saved run name, execution identity/time, counts, and failure rate. Deleted live runs may leave historical evidence; disable their navigation links and explain that state.
- Paginate retained execution rows with stable ordering; include run grouping or subtotals. Historical source totals must reconcile with the card, including a stale snapshot whose selections differ from current settings. Distinguish current selection count from selection count at calculation in the detail view.
- Keep existing snapshot retention. If a requested snapshot expired, show “Report no longer available” and allow reloading the latest report.

### Confirmed Error Rate source and period semantics

- Dashboard values and trends come exclusively from persisted results of the existing daily calculation, not a new query calculating rates from raw test-run items. Drill-down uses saved snapshot source rows. Live entities may be consulted for permitted navigation, not to recompute historical values.
- Each trend point represents the Error Rate calculated at that snapshot's `calculatedAt`. Its underlying execution population remains the existing rolling 90-day/IQR-filtered/capped population. It is not the error rate of executions occurring on that calendar day.
- A selected period filters calculation timestamps, not underlying execution timestamps. The same execution can contribute to several daily snapshots; never sum snapshot denominators/numerators into a supposed period execution rate, which would double-count contributions.
- Add an authorized history read contract under the existing reporting resource, such as `GET /api/v1/projects/:projectId/automation-failure-rate/history?from=...&to=...`. Return saved snapshot IDs, timestamps, stored rates, supporting counts, and retained-history boundaries. Use explicit UTC timestamp bounds `[from, to)` and stable ordering by calculation timestamp and ID. Daily display buckets use UTC consistently; disclose this in date controls.
- Line/bar/table views render saved history. Missing calculation days remain gaps, not zero or interpolated results. A stored null rate is “No eligible results”; do not manufacture historical availability from today's configuration. Current stale/awaiting-refresh status remains distinct from historical points.
- Existing retention is approximately 396 days and cleanup occurs during the reporting job. Show unavailable/partial history where the selected range predates retained data; do not backfill earlier days from current test-run data.
- Changing project reporting selections can change the population between snapshots. Do not label a rate change as proof of a regression under an unchanged population. Saved source rows support contributor inspection, but current storage does not establish a complete historical configuration-change marker.
- Confirmed number view for a selected period: show the latest saved calculation within that period, with its timestamp. Select by `calculatedAt` descending, then snapshot ID descending as a deterministic tie-break. If no calculation exists in the period, show “No calculation available for this period”; never fall back to a calculation outside the selected range. If the latest calculation has a null rate, show its unavailable state rather than substituting an older numeric result. An optional first-to-last percentage-point change remains a separate, unconfirmed presentation enhancement.
- History responses and tests must cover missing days, null results, multiple calculations on a day, exclusive end boundary, period outside retention, and snapshot-consistent drill-down. Prefer returning actual calculation points rather than silently inventing one result per day.

## Persistence and shared contracts

Use TypeORM migrations and register new entities in `backend/src/database/database.config.ts`.

| Table | Required fields / constraints |
| --- | --- |
| `dashboards` | Generated numeric ID, required numeric project FK, `kind` (`project_default` or `personal`), nullable numeric `ownerUserId` FK, plain-text name, `schemaVersion`, integer `revision`, creation/update timestamps. CHECK enforces null owner for project default and non-null owner for personal. Partial unique index on project ID where kind is project default; personal owner/project lookup index. Project deletion cascades all dashboards; user deletion cascades only owned personal dashboards. |
| `dashboard_widgets` | UUID widget ID, dashboard FK with cascading deletion, metric key/version, view key/version, plain-text title, validated `metricConfig` and `viewConfig` JSONB, validated responsive `layouts` JSONB, enabled flag. |
| `dashboard_preferences` | Numeric user/project FKs with cascading deletion, unique `(userId, projectId)`, nullable selected-dashboard FK with `ON DELETE SET NULL`. Application validates the referenced dashboard is this project's default or this user's personal dashboard; null resolves to Project Default. |

Widget IDs are generated in the client draft so new widgets can be edited before Save; validate UUIDs, uniqueness, and ownership on save. An ID belonging to another dashboard must never be reparented. Numeric domain IDs remain numeric in config and API contracts.

Define shared discriminated types in `shared/src/dashboard/` exported through `shared/src/index.ts`: dashboard, capabilities, widget, layout per breakpoint, metric catalog, canonical metric results, widget result, automation drill-down. Metric results are independent of renderer types, as specified in the architecture contract. Backend validation follows existing DTO/class-validator conventions. Configuration is metric-specific; reject unknown keys and unsupported filters. Project identity comes from the route, never a filter override.

First release supports no arbitrary filters. Add folder/tag filters only where the implementation defines and tests them; then advertise them in that metric's catalog. Error Rate supports a saved-calculation period selector; its underlying execution population remains unfiltered beyond the existing calculation policy. Do not expose owner/team/execution-date selectors without a real entity and query meaning.

Save the complete widget collection in one transaction, including removals. Use `expectedRevision` for optimistic concurrency; return 409 on stale saves and preserve the draft for recovery. Project-default creation must tolerate simultaneous requests through its partial unique constraint; reset is atomic and revision-checked. Enforce same-project ownership for every dashboard/widget/preference reference. Personal names are unique per owner/project after trimming and case normalization; shared default is identified by kind, not its display name.

Include Project Default layout/configuration in project backups; exclude personal dashboards and display preferences. Restore a fresh shared dashboard/widget identity, remap any folder/tag references, report unavailable references/retired metrics, and retain recoverable unavailable states rather than inventing data. Older backups without a dashboard section get the system starter default. Shared reporting selections remain included under their existing backup contract. Restore requires existing restore permission and is audited; routine default edits require `MANAGE_PROJECT_DASHBOARDS`. Unknown persisted schema versions get a recoverable state, never silent deletion.

## REST contract and authorization

All routes use the existing NestJS auth/API-key flow and `{ data, meta }` envelope, not Next.js route handlers.

| Method | Route under `/api/v1/projects/:projectId` | Behavior |
| --- | --- | --- |
| GET | `/dashboards` | List Project Default plus caller-owned personal dashboards, including selected ID and edit capability. Ensure initial shared default exists. |
| POST | `/dashboards` | Create a named personal dashboard from empty layout or an accessible `sourceDashboardId`; generate new IDs. |
| GET | `/dashboards/:dashboardId` | Return shared default or caller-owned personal dashboard, verified against route project. |
| PUT | `/dashboards/:dashboardId` | Save name/widgets with `{ expectedRevision, name, widgets }`; personal owner or shared-default management scope required. |
| DELETE | `/dashboards/:dashboardId` | Delete caller-owned personal dashboard using expected revision; select Project Default if necessary. Reject shared-default deletion. |
| POST | `/dashboards/:dashboardId/reset` | Personal: copy current project default. Shared default: admin restores system starter. Revision-checked and atomic, with distinct UI wording. |
| PUT | `/dashboard-preference` | Persist caller's selected dashboard using `{ dashboardId }`; validate accessible dashboard in this project. |
| GET | `/dashboard/widget-catalog` | Return metric/type compatibility, defaults, bounds, supported filters, and required scopes; list only permitted, implemented metrics. |
| POST | `/dashboard/widgets/data` | Evaluate bounded draft/saved widget configs; return individual result states. |

Resolve the owner from the authenticated local user, including API-key owner. Verify current project membership (or existing super-admin policy) and API-key project allowlist on every endpoint. Saving personal presentation preferences does not require project-wide write permissions, but each saved/evaluated metric must be permitted for that caller. Shared-default writes additionally require `MANAGE_PROJECT_DASHBOARDS`, including that scope on API keys. Management scope grants layout maintenance, never access to otherwise forbidden metric data or other users' personal dashboards.

Reading a shared layout returns its validated presentation metadata, not other users' data or stored metric results. Copy/reset to a personal dashboard includes only source widgets the caller is permitted to configure and explains any omissions; it never changes the shared source. Project Default itself always retains the complete admin-maintained configuration.

Do not treat `@RequireScope(READ_TEST_CASES, READ_TEST_RUNS)` as requiring both. Use one reusable dashboard access policy for membership/project restrictions, then enforce **all** declared scopes per metric, following existing JWT role and API-key scope semantics. Never query a forbidden metric and remove its result afterward. A caller losing a metric scope receives a restricted widget state; losing membership denies the whole dashboard. Existing restricted widget records may be retained unchanged during unrelated edits, but cannot be newly added or reconfigured.

The existing all-in-one stats endpoint mixes test-case, run, folder, and workload data behind `READ_TEST_CASES`. Do not use it as a permission bypass for narrower metric access. Extract/reuse authorized aggregate helpers or query separately.

Batch responses use a result per submitted widget ID:

```ts
type WidgetResult =
  | { status: 'ready'; data: WidgetData; fetchedAt: string }
  | { status: 'unavailable'; code: string; message: string }
  | { status: 'forbidden'; code: 'missing_scope'; message: string }
  | { status: 'error'; code: string; message: string };
// Automation WidgetData preserves AutomationFailureRate.availability,
// counts, nullable failureRate, calculatedAt, and snapshotId.
```

Malformed batch envelope, duplicate IDs, or limits exceeded return 400; invalid config/unknown metric for an individual widget produces that widget's error, allowing valid widgets to render. Sanitized errors contain no SQL or credentials. No numeric fallback on failure.

Suggested initial limits: 20 personal dashboards per user/project, 30 widgets per dashboard/batch, 80-character dashboard name, 120-character widget title, 100 rows maximum per paginated table request, bounded integer grid coordinates and min/max sizes from the registry. Deduplicate identical authorized metric/filter queries per request; cap query concurrency at four. Validate referenced folder/tag IDs belong to this project. Apply existing request limits and record batch/query latency before adding cache or infrastructure.

## Frontend behavior and design

Extend `frontend/src/components/projects/` with a `dashboard/` subfolder and use `frontend/src/lib/api/projects.ts` for API calls. Keep rendering registries in the frontend and data/authorization registries in the backend; catalog contracts connect them.

- Read and follow root `DESIGN.md` and `frontend/src/app/globals.css`. Use token colors, typography, radius, spacing, chart palette, `max-w-6xl`, weight at most 600, and token-based destructive states. Correct inherited raw colors/`font-bold` in the replaced dashboard UI.
- Load metadata, layout/catalog, and widget data independently. A denied or failed automation request must not become a silently missing card as it does in the current route's catch-to-null behavior.
- Client-only grid and chart integration; avoid SSR access to browser APIs. Verify APIs against the versions installed during implementation.
- Persist layouts by breakpoint (desktop 12 columns, tablet 6, mobile 1). Generate safe initial compact layouts when missing; resizing a viewport must not overwrite a different breakpoint's saved layout.
- Enable drag/resize only in Edit mode with dedicated handles. Supply keyboard Move earlier/later and size controls; provide labeled icon actions, focus management, chart text/table alternatives, and usable touch controls.
- Add a dashboard switcher with shared/personal badges, create/copy/rename/delete actions, and persisted selection. Switching with a dirty draft offers Save, Discard, or Stay; do not discard edits silently. Admins see a separately labeled shared-default edit action.
- Save clears the dirty state only after success; Cancel restores the last saved state. Warn on leaving with unsaved edits. Personal Reset copies Project Default after confirmation; admin Restore starter layout explicitly describes its shared impact. Shared saves never overwrite personal dashboards.
- Picker/config panels show only supported metrics/views/filters. View changes preserve metric config and widget identity and adapt the canonical result; permit repeated instances of the same metric. Hide preserves configuration and stops automatic fetching; Remove deletes on Save. Each widget has independent loading, retry, empty, restricted, unavailable, and error states.
- Cancel obsolete requests on project/config changes; stale responses cannot overwrite the current project or draft. Data cache keys include project, caller, metric, and normalized filters.

## Delivery plan

Execution order is now governed by the [implementation flow](2026-10-07-dashboard-implementation-flow.md): dashboard skeleton, then complete metric slices one at a time, then integrated release checks. The broad phases below remain coverage checklists, not instructions to build every backend before delivering metric UI.

### Phase 1 — Contract and metric baseline

Files: `shared/src/`, `backend/src/automation-reporting/`, `backend/src/projects/`, existing reporting and dashboard tests.

1. Lock named metric definitions, scopes, canonical result kinds, compatible view keys, versions, limits, and responsive layout contract from this document and the architecture contract. Derive the backend catalog from registered metric definitions and test frontend renderer coverage.
2. Add regression coverage for unchanged calculation semantics and all availability states before adapting the product label to Error Rate.
3. Add snapshot identity, saved-calculation history, and paginated contributors; verify period bounds, missing/null history, retention, snapshot ownership, reconciliation, expiration, and deleted-run behavior.
4. Inventory each existing overview widget and explicitly retain it as a widget or overview section with its required scopes. Do not equate module/folder or error/failure concepts.

Acceptance: real metric sources and contracts are documented and tested; no duplicate reporting calculation; deferred metrics cannot produce production values.

### Phase 2 — Persistence and backend dashboard API

Files: new `backend/src/dashboards/` module/entities/DTOs/registries/controller/service/tests; `backend/src/app.module.ts`; database config and migrations; shared contracts; backend/frontend scope enums and scope pickers; role provisioning; project backup service/tests.

1. Add reversible migrations, one shared default per project, multiple personal dashboards, preferences, independent copy IDs, name/quantity constraints, version/revision support, and atomic replacement/reset/delete fallback. Include shared-default backup/restore compatibility.
2. Implement management scope and admin-role provisioning, centralized dashboard capabilities/access policy with a future grant extension, separate per-metric checks for JWT/super-admin/API-key calls, shared edit auditing, and strict personal ownership.
3. Implement inventory/coverage/folder handlers and the automation report adapter. Avoid mixed stats queries before authorization.
4. Implement catalog, canonical result providers, metric/view compatibility validation, data batch isolation, bounds, query deduplication independent of view choice, and sanitized errors. Keep composition and metric services separate.

Acceptance: cross-user/project/widget-ID/preference attacks fail; concurrent shared-default creation and personal limits are safe; only authorized admins edit the shared default; stale saves return 409; shared edits do not alter personal copies; backup/restore preserves the shared default; valid results survive neighboring failures.

### Phase 3 — UI integration

Files: existing project page and `ProjectDashboard.tsx`; new `frontend/src/components/projects/dashboard/`; API client; frontend type exports; package manifest/lockfile if a grid dependency is added.

1. Integrate client grid/charts, number/pie/donut/bar/table/line view registry and adapters, and default widgets behind the existing project route. Error Rate history views use persisted calculation points. Adding a metric must not require editing dashboard lifecycle or grid code.
2. Add dashboard switcher, create/copy/rename/delete, remembered selection, clearly separated admin default editing, picker/configuration, local drafts, Save/Cancel/Reset, responsive layouts, keyboard alternatives, and independent widget states.
3. Integrate reporting availability and snapshot contributor detail; link to existing settings without embedding shared-setting edits in the personal widget form.
4. Preserve overview access and replace inherited design violations in changed UI.

Acceptance: users switch between shared default and multiple private dashboards; selection survives reload; admin changes reach shared viewers without modifying copies; personal deletion falls back safely; add/hide/remove/rename/move/resize survive Save and reload; Cancel restores; mobile/keyboard work; failed/conflicting saves retain drafts; switching dashboards/projects cannot leak data or lose drafts.

### Phase 4 — Release validation and documentation

1. Backend tests: migration reversibility/cascades; ownership and membership revocation; API-key restrictions; shared-default management scope and audit; nondeletable default; personal create/copy/privacy/limits/name uniqueness; selected-dashboard access and delete fallback; every metric's scopes; duplicate IDs and foreign references; atomic saves/reset; concurrent defaults/admin saves; shared-default backup remapping and older-backup fallback; partial batches and limits.
2. Reporting tests: no selection/snapshot/eligible results; stale settings/overdue snapshot; failed+error numerator; excluded statuses; lookback/cap/IQR behavior; weighted aggregation and rounding; latest card/detail consistency.
3. Frontend tests: shared/personal switcher and remembered selection, admin controls, permission-filtered copies, copy independence, create/rename/delete/reset, dirty-switch recovery, unavailable/restricted states, edit/save/cancel/conflict recovery, chart accessibility, contributor pagination, breakpoint persistence, obsolete-response protection.
4. Add a release-gate flow under `e2e/` using the existing fake auth/full-stack harness: admin edits shared default; ordinary user cannot edit it; two users see the change; a personal copy stays unchanged; multiple dashboards switch/reload correctly; deletion falls back; second-user/project isolation, unauthorized metric, and report detail. Use reporting fixtures to avoid waiting for the daily scheduler.
5. Run `npm run typecheck`, affected backend/frontend suites, workspace builds, and configured lint where functional. Report unrelated baseline failures distinctly; do not claim a skipped check passed.
6. Update user/backend/frontend docs, keep source links pointing here, and verify Markdown links. If code changes are made during implementation, run `graphify update .` as required by the agent guide.
7. Verify architecture contracts: new metric using an existing data kind needs no grid/CRUD edits; changing views preserves metric meaning; duplicate instances deduplicate queries; retirement retains recoverable widgets; simulated future viewer grants cannot bypass membership or metric scopes.

Acceptance: all required behavior has evidence, no fabricated metrics, no unexpected loss of overview functionality, and source docs cannot direct new work to obsolete contracts.

## Review findings and resolution

| Priority | Finding | Resolution in this plan |
| --- | --- | --- |
| High | September reporting contract differs materially from shipped code: error vs failure, latest execution vs daily filtered history, denominator and state differences. | Preserve and document current behavior; a policy change requires a separate metric/decision. |
| High | Generic dashboard has no project FK and uses UUIDs for existing numeric identities. | Project-scoped dashboards with one shared default, private owner-scoped personal dashboards, numeric domain FKs, and UUID widget IDs. |
| High | Admin-maintained defaults and multiple dashboards introduce shared-edit and ownership ambiguity. | Explicit management scope, viewer-specific metric checks, independent personal copies, remembered selection, shared audit, and revision conflicts. |
| High | Mixed batch metrics can leak run/folder data if guarded only by inventory scope or ANY-scope decorator. | Membership check plus all required scopes per metric before queries; no reuse of unauthorized mixed aggregates. |
| High | Stubbed metrics can mislead users; maintenance, sprint, RAG failure, and coverage gaps lack approved definitions. | Defer them and prohibit sample production values. |
| Medium | Existing snapshot response has no contributor identity, so detail can race a refresh. | Add snapshot identity; scope/paginate persisted source rows. |
| Medium | Single desktop layout and missing concurrency policy risk overwritten preferences. | Per-breakpoint persistence, revisions, atomic saves/reset, safe default creation. |
| Medium | Original module chart differs from existing direct-root-folder counts. | Define direct per-folder counts including nested/Unfiled; do not relabel a partial aggregate. |
| Medium | Fixed dashboard replacement can discard existing overview sections. | Inventory and preserve them explicitly before rollout. |
| Medium | Current fetch suppresses report failures; parts of old UI violate design tokens/weight. | Independent visible widget states and design cleanup within changed UI. |

Review verdict: the combined direction is coherent and implementable in the phases above. The first release is ready for implementation planning with these defaults. The deferred metric definitions and any desired change to reporting statistics remain product decisions, not prerequisites for dashboard customization. Implementation has not been executed or runtime-tested as part of this documentation review.
