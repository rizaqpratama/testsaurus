# Dashboard Architecture Contract

Status: Architecture for the [merged dashboard plan](../plans/2026-10-07-customizable-project-dashboard.md); implementation pending.

Build these boundaries incrementally using the [implementation flow](../plans/2026-10-07-dashboard-implementation-flow.md): shell first, then complete metric slices. Generic renderers are added when a real metric needs them; provider and renderer fixtures remain confined to tests/previews.

Metric-specific source prerequisites and widget delivery tasks live in the [key metric widget addition plan](../plans/2026-10-07-key-metric-widget-additions.md). Establish domain calculation/import and historical read contracts before enabling a widget; renderers do not supply missing business data.

Test Coverage's confirmed pipeline is project summary function → daily scheduler job → dedicated snapshot table → authorized snapshot reader/metric provider → widget view. Capture includes each project and is independent of dashboard traffic. Formula: auto / all active non-embedded test-case records × 100, using existing `status` and `automationTestCoverage` columns; all automation categories are included in the denominator. Number view uses the latest in-period snapshot; empty population is unavailable. Widget reads never calculate live coverage or fabricate missing history. A project-total snapshot supports project-level history; dimensional filtering and historical contributors require additional stored evidence. A separate automation-qualification function checks continued auto eligibility; its criteria and write policy remain pending. If approved to update classifications, coordinate that domain operation before capture. Test Case Health States independently derives execution health and does not own auto-qualification updates. Neither responsibility belongs in renderers/read providers.

## Boundaries

Separate metric calculation, widget presentation, dashboard composition, and dashboard access. A dashboard is a collection of widget instances; a widget references a predefined metric and selects a compatible view. Changing views never changes the meaning of the metric.

```mermaid
flowchart LR
  UI[Dashboard page and editor] --> API[Dashboard API client]
  API --> Access[Dashboard access policy]
  Access --> Composition[Dashboard composition service]
  Composition --> Store[Dashboards, widgets, preferences]
  API --> Batch[Widget data service]
  Batch --> Permissions[Metric permission checks]
  Permissions --> Metrics[Metric registry and providers]
  Metrics --> Domains[Existing domain services and aggregates]
  Batch --> Results[Canonical metric results]
  Results --> Views[View registry and adapters]
  Views --> Render[Number, pie, donut, bar, table, line]
  Grants[Future dashboard grants] -.-> Access
```

## Module responsibilities

| Module | Owns | Must not own |
| --- | --- | --- |
| Shared dashboard contracts | IDs, widget/config schemas, canonical result unions, catalog and capabilities | React components, TypeORM entities, database queries |
| Dashboard composition service | Create/copy/rename/delete, atomic widget replacement, reset, revisions, name/quantity limits | Metric calculations or chart rendering |
| Dashboard access policy | Project membership, dashboard ownership/default management, future grants, allowed actions | Metric data authorization |
| Metric access policy | All required scopes for each metric, project-scoped filter checks | Sharing grants that bypass metric scopes |
| Metric registry/providers | Stable metric identity, version, config validation, scopes, query provider, compatible views | Dashboard lifecycle or chart-library props |
| Widget data service | Bounded batches, permission checks before queries, request deduplication, partial results | Personal layout changes |
| Frontend view registry | View components, supported data kinds, presentation schemas, defaults and size bounds | Fetching domain data or calculating business metrics |
| Frontend dashboard editor | Local drafts and commands, switcher, layout, Save/Cancel, conflict recovery | Independent copies of backend access rules |

Suggested structure follows existing module/component conventions:

```text
shared/src/dashboard/
  contracts.ts                 # exported through shared/src/index.ts
backend/src/dashboards/
  dashboard.controller.ts
  dashboard.service.ts         # composition and transactions
  dashboard-access.policy.ts
  metric-access.policy.ts
  widget-data.service.ts
  metric-registry.ts
  metrics/                     # one provider/definition per metric
  dto/
  entities/
frontend/src/components/projects/dashboard/
  DashboardPage.tsx
  DashboardSwitcher.tsx
  DashboardGrid.tsx
  WidgetShell.tsx
  WidgetPicker.tsx
  WidgetConfigPanel.tsx
  view-registry.ts
  views/                       # generic data-driven renderers/adapters
  hooks/                       # load/data hooks and isolated editor draft
```

Keep related definitions together rather than building generic plugin loading or inheritance frameworks. Register metrics explicitly through NestJS providers. Catalog responses are derived from those definitions, not a separately maintained backend list. Frontend registry implements view keys; it does not duplicate business metric definitions.

## Metric and view contracts

Define canonical metric results independently of the chosen renderer:

- `scalar`: named value, unit, nullable value/availability, optional supporting counts.
- `category_series`: stable category keys, labels, numeric values, totals/units, optional grouping metadata.
- `tabular`: typed column schema, bounded rows, pagination metadata.
- `automation_report`: Error Rate using existing calculation counts, availability, calculation timestamp and snapshot identity; product terminology changes, formula does not.
- `time_series`: ordered persisted calculation points with timestamps, snapshot IDs, nullable values, units, supporting counts, and history completeness/retention metadata. Error Rate points come from saved daily snapshots, not raw execution-period recomputation.

Providers return a shared discriminated union with metric key/version and timestamps. They must not return ApexCharts options, React markup, or make chart-specific queries. A category result supports pie, donut, bar, and table through view adapters. A table represents the same displayed categories and explains any “Other” bucket; full raw detail uses a separately paginated drill-down. This prevents accidental percentage/count or aggregate/detail changes when switching views.

Registry definitions declare `resultKind`, `supportedViews`, `defaultView`, `requiredScopes`, config schema/version, unit/format rules, and optional drill-down capability. Renderer definitions declare compatible result kinds, presentation schema/version, component/adapter, and breakpoint size bounds. Backend rejects unsupported metric/view combinations on save and evaluation; the UI lists only compatible choices. Allow number cards only for explicit scalar results or named scalar fields declared by the metric definition, never an invented reduction of a table.

View keys for the initial renderer set: `number`, `pie`, `donut`, `bar`, `table`, `line`. Use these canonical keys consistently in new contracts; the earlier brief's `metric_card`, `donut_chart`, and `bar_chart` are historical labels. Compatibility examples:

| Metric | Views |
| --- | --- |
| Test case count | Number |
| Automation status distribution | Pie, donut, bar, table |
| Test cases by folder | Bar, table; pie/donut only if its definition explicitly enables meaningful part-to-whole display |
| Automation Error Rate (`automation_error_rate`) | Number with availability/supporting counts; line/bar/table for saved calculation history; contributor table is a drill-down, not a second formula |

Error Rate's provider adapts the existing reporting service and persisted daily snapshots while retaining the current formula, IQR filtering, rolling window, cap and schedule. A period selector selects calculation points by `calculatedAt`; it does not recalculate from executions in that period. Use explicit result variants for current report versus history, with compatibility declared per view. Missing days/null values remain gaps/unavailable states. Do not aggregate overlapping snapshots into a period execution rate. Existing `failureRate` fields and reporting paths may remain compatibility identifiers behind the adapter. The confirmed number view always shows the latest saved project calculation and its timestamp, independent of period, ordered by calculation time then snapshot ID. No saved calculation yields unavailable; a null latest result must not fall back to an older numeric result. Line/bar/table views remain restricted to the selected period.

A widget instance stores `id`, `dashboardId`, `metricKey`, `metricVersion`, `metricConfig`, `viewKey`, `viewConfig`, `viewVersion`, title, enabled state, and responsive layouts. Metric config controls permitted data filters; view config controls presentation such as orientation/legend/formatting. Dashboard storage never contains fetched metric results or bearer credentials.

## Widget lifecycle and extension rules

Test Execution Summary reuses authorized execution evidence helpers while owning a distinct population contract: all automated project runs by default, or validated selected run IDs stored per widget. Its completed-build count and scenario-category totals are separate counting units; render adapters select named scalar fields/distributions/table variants without changing population. Incomplete executions stay outside finalized totals. It never uses Error Rate selection settings or snapshot calculations. Model bar stacking as a presentation option, not a separate business metric.

Failure Trends shares project-scoped scenario identity, execution evidence selection and exact-build navigation helpers with Health. Its own providers use all qualifying automated results in the selected period (default 30 days), without Health's last-N cap or Error Rate's snapshot/IQR/reporting-selection policy. Register separate daily trend and recurrence-ranking metrics; recurring means at least two failed/error executions. Counts and percentages come from period aggregates, while current Health is separately labeled enrichment. Renderers consume canonical results; neither Health classification nor Error Rate calculation is reused as a trend formula.

Test Case Health States follows a separate pipeline: approved scenario history selector → pure classifier → authorized summary/detail readers → category widget and scenario drill-down. It covers auto-coverage cases, presents state counts and compact outcome chips with exact build links, and never writes coverage classifications. Metric config carries `historyWindowSize` (default 10) and `recencyDays` (default 30); summary/detail share both and one evaluation time. Select latest qualifying automated outcomes per scenario within recency, one final result per execution. Pass rate is passed / (passed + failed + error); skipped/other/not-executed activity is separate. Healthy ≥90%, Flaky ≥50% and <90%, Failing <50%; Unknown with no qualifying recent result. Classify shorter samples and show their size; compare unrounded rates. Remaining identity/partial-execution/filter details live in the metric addition plan. Keep this metric-specific UI outside dashboard composition/grid and separate from snapshot-based coverage/error providers.

- Add: picker selects metric and compatible view; generate a fresh widget ID, validated default config and layout in the local draft. Allow multiple instances of the same metric with different supported filters/views.
- Change view: keep widget ID, metric/filter identity and result cache; reset incompatible view options, validate new size bounds, and adjust responsive dimensions in the draft. The view adapter handles the same data result; no metric recomputation is required solely for a view change.
- Hide: keep config/layout; stop automatic data requests while hidden. Remove: delete the instance on Save in the same revision-checked transaction. Removing one instance never deletes a metric definition or affects other dashboards.
- Copy dashboard: create new dashboard/widget IDs, preserve validated configs/layouts, omit forbidden metrics with explanation. No metric data or sharing grants are copied.
- Retire a metric/view: stop offering it in the picker, retain saved instances with a recoverable unavailable state, and offer an explicit migration/replacement if compatible. Never silently delete saved widgets or reinterpret values.
- Add a metric: implement its provider/definition and tests, register it, publish contract/version and supported views. Existing generic views should render it without editing the grid/switcher/composition service.
- Add a view: implement renderer/adapter and presentation schema, register its view key, declare metric compatibility, and add compatibility tests. No change to metric calculation or dashboard ownership is required.

Schema migration functions must be explicit and tested. Unsupported future versions show a recoverable state. Defaults and copies use the same validators as manual edits. Contract tests verify every catalog view has a frontend renderer, every enabled metric has a provider, and result kinds match declared view adapters.

## Multiple dashboards and future sharing

Keep dashboard **kind**, **ownership**, and **access grants** independent. `kind = personal` means user-owned; it does not mean permanently unshareable. It is private by default because no grants exist. `project_default` stays a special project-owned kind, rather than a grant applied to a personal dashboard.

First release access policy returns capabilities such as `canView`, `canEdit`, `canDelete`, `canCopy`, `canManageSharing`, and `canMaintainDefault`. UI controls use these server-computed capabilities. The first release policy grants personal access only to the owner and does not expose sharing endpoints. Centralize all dashboard-ID lookups, listing, copies, preferences, and future saved-widget evaluation through this policy; avoid scattered `ownerUserId === user.id` conditions in controllers/components.

Future sharing adds a normalized `dashboard_grants` table and migration without changing existing dashboard/widget identity:

| Field | Contract |
| --- | --- |
| `dashboardId` | FK; deletion cascades grants. Only user-owned dashboards may have explicit grants. |
| `granteeUserId` | FK; unique `(dashboardId, granteeUserId)`; deletion cascades. |
| `permission` | Initially `viewer`; future editor permission requires a separate collaborative editing decision. |
| `grantedByUserId`, timestamps | Audit attribution and grant lifecycle. |

Sharing is deferred product functionality, but the following access invariants guide the initial architecture:

1. Owner can grant/revoke view access only to a current member of the same project. A grant never grants project membership or metric scopes. No public URLs, cross-project sharing, or implicit access for all members.
2. Every request checks current membership/project allowlist, dashboard access, and then metric scopes. This applies to list/read/data/copy/preferences, including API-key calls; checking eligibility only when the share is created is insufficient.
3. When enabled, recipients see **Shared with me** in the switcher and can select the dashboard. It is the owner's live layout; owner saves appear on next fetch. Recipients can copy permitted widgets into their own dashboard but cannot edit/delete/share the original.
4. Sharing revocation or dashboard deletion removes listing/read/data access immediately on the next request and invalidates dashboard access caches. A remembered selection resolves to Project Default when access is lost. Owner changes do not overwrite recipients' independent copies.
5. Membership removal revokes/removes relevant grants so rejoining does not silently restore old shares; define this integration with member-removal workflows when sharing is implemented. Loss of owner membership also makes their dashboards unavailable to recipients; retain private content under the project's retention policy rather than treating grants as continued authority.
6. Layout access does not expose owner identity credentials, fetched results, or saved query text beyond validated configuration metadata. Owner permissions are never used to query data for a recipient.
7. Future shared-dashboard data requests carry `dashboardId` and widget IDs; the server resolves saved configs after checking grants. Permission-check draft configs separately for owners/editors. Revoked recipients cannot evaluate saved widgets through an unguarded alternate route.
8. Audit grants/revocations. Do not export personal dashboards/grants in ordinary project backups. Explicit account/dashboard export can be designed separately.

No dormant share table or unused sharing endpoints are required in the first release. Build the central policy, capabilities, and owner/kind separation now; add grants and UI later. Personal dashboard quotas count owned dashboards, not dashboards shared by someone else.

## Cache and editor isolation

Metric data cache keys use project, caller authorization context, metric key/version, and normalized metric config. View choice, title, layout, and dashboard ID do not change the calculation; they can reuse an authorized result. Requests for saved widgets always recheck dashboard access before serving any cached result. Avoid caching permission decisions across membership/grant changes.

Dashboard/layout cache keys use project, dashboard ID, and revision. Access-filtered listing/preferences are caller-specific. Editor drafts are keyed by dashboard ID and base revision, never one mutable global draft; changing project/dashboard cannot apply changes or late responses to a different dashboard.

## Architecture acceptance checks

- Adding a metric with an existing result kind requires no changes to dashboard CRUD, grid, switcher, or ownership policy.
- Adding a compatible view requires no changes to metric queries or business formulas.
- View switching preserves widget ID/config/value semantics; duplicate metric instances deduplicate identical authorized queries.
- Removing/hiding a widget is local to its dashboard and does not affect other users, dashboards, metrics, or reporting selections.
- Multiple personal dashboards preserve independent names, layouts, revisions, and selection per user/project.
- Policy tests use a simulated future grant resolver to verify viewer-only access, membership loss, revocation, preference fallback, and independent metric scope checks without shipping unused sharing infrastructure.
- Catalog/provider/renderer coverage and version migrations have focused contract tests. An unsupported metric/view remains recoverable after restart or deployment.
