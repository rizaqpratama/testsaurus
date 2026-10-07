# Dashboard Architecture Contract

Status: Architecture for the [merged dashboard plan](../plans/2026-10-07-customizable-project-dashboard.md); implementation pending.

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
  Views --> Render[Number, pie, donut, bar, table]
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
- `automation_report`: existing failure-rate counts, availability, calculation timestamp and snapshot identity.

Providers return a shared discriminated union with metric key/version and timestamps. They must not return ApexCharts options, React markup, or make chart-specific queries. A category result supports pie, donut, bar, and table through view adapters. A table represents the same displayed categories and explains any “Other” bucket; full raw detail uses a separately paginated drill-down. This prevents accidental percentage/count or aggregate/detail changes when switching views.

Registry definitions declare `resultKind`, `supportedViews`, `defaultView`, `requiredScopes`, config schema/version, unit/format rules, and optional drill-down capability. Renderer definitions declare compatible result kinds, presentation schema/version, component/adapter, and breakpoint size bounds. Backend rejects unsupported metric/view combinations on save and evaluation; the UI lists only compatible choices. Allow number cards only for explicit scalar results or named scalar fields declared by the metric definition, never an invented reduction of a table.

View keys for the initial renderer set: `number`, `pie`, `donut`, `bar`, `table`. Use these canonical keys consistently in new contracts; the earlier brief's `metric_card`, `donut_chart`, and `bar_chart` are historical labels. Compatibility examples:

| Metric | Views |
| --- | --- |
| Test case count | Number |
| Automation status distribution | Pie, donut, bar, table |
| Test cases by folder | Bar, table; pie/donut only if its definition explicitly enables meaningful part-to-whole display |
| Automation failure rate | Number with availability/supporting counts; contributor table is a drill-down, not a second formula |

A widget instance stores `id`, `dashboardId`, `metricKey`, `metricVersion`, `metricConfig`, `viewKey`, `viewConfig`, `viewVersion`, title, enabled state, and responsive layouts. Metric config controls permitted data filters; view config controls presentation such as orientation/legend/formatting. Dashboard storage never contains fetched metric results or bearer credentials.

## Widget lifecycle and extension rules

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
