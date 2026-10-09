# Codex Prompt: REST-first Customizable Dashboard for Testsaurus

> Historical source brief. For new dashboard work, use the [merged project dashboard plan and review](../docs/superpowers/plans/2026-10-07-customizable-project-dashboard.md). It reconciles this idea with current project scoping, authorization, real metric sources, and the implemented automation failure-rate report.

## Task

Implement a REST-first customizable dashboard for Testsaurus.

Users should be able to:

1. Pick which widgets to show.
2. Drag and resize widgets.
3. Rename widget labels/titles.
4. Configure basic widget filters.
5. Persist dashboard layout and widget configuration per user.

Do **not** introduce GraphQL for this task.

---

## Context

Testsaurus is an internal AI-powered test case management platform.

Current preferred stack:

- Frontend: Next.js App Router
- UI: shadcn/ui + Tailwind CSS
- Backend: Prefer Next.js API routes for this task unless the repository already uses NestJS for APIs
- Database: PostgreSQL
- Dashboard layout: `react-grid-layout`
- Charting: Use existing chart library if available; otherwise use Recharts
- Language: TypeScript

Product context:

- Testsaurus manages test cases.
- It is intended to replace Cucumber Studio for around 40,000 test cases.
- The dashboard should show relevant metrics for QA, automation, test maintenance, sprint planning, and AI/RAG quality.

---

## Important Product Direction

Keep this pragmatic.

### Build

- Predefined widget registry
- Predefined metric registry
- User-customizable layout/configuration
- Batched REST endpoint for widget data
- PostgreSQL JSONB persistence
- Default dashboard for new users

### Do Not Build

- GraphQL
- Custom SQL query builder
- Arbitrary user-defined formulas
- Full BI/dashboard builder
- New infrastructure
- Background precomputation
- Complex permission framework beyond existing auth patterns

---

## Expected User Experience

Dashboard page should:

- Show a grid of widgets.
- Have an edit mode toggle.
- Allow users to add widgets.
- Allow users to remove or hide widgets.
- Allow users to drag widgets.
- Allow users to resize widgets.
- Allow users to rename widget titles.
- Allow users to configure basic filters if supported.
- Allow users to reset dashboard to default.

Default dashboard should include:

1. Total Test Cases
2. Automation Coverage
3. Unmaintained Test Cases
4. Coverage Gaps
5. Test Cases by Module
6. Upcoming Sprint Impact
7. Top Failed Search Queries

If some metrics are not yet available in the existing codebase, implement mocked or stubbed handlers with TODO comments and stable response contracts.

---

## Data Model

Add tables if they do not exist.

Preferred schema:

```sql
CREATE TABLE dashboards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);

CREATE TABLE dashboard_widgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dashboard_id UUID NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  widget_type TEXT NOT NULL,
  title TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  layout JSONB NOT NULL,
  enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);
```

If the project uses Prisma, Drizzle, TypeORM, or another migration tool, follow the existing migration pattern instead of raw SQL.

---

## Widget Types

Implement these widget visualization types:

```ts
export type WidgetType =
  | "metric_card"
  | "donut_chart"
  | "bar_chart"
  | "table";
```

---

## Metric Keys

Implement these metric keys:

```ts
export type MetricKey =
  | "test_case_count"
  | "automation_status_distribution"
  | "unmaintained_test_case_count"
  | "coverage_gap_count"
  | "test_cases_by_module"
  | "upcoming_sprint_impact"
  | "top_failed_search_queries";
```

---

## Shared Types

Create shared dashboard types, preferably in:

```txt
src/features/dashboard/types.ts
```

Types:

```ts
export type DashboardLayoutItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type DashboardWidgetConfig = {
  metric: MetricKey;
  filters?: {
    projectId?: string;
    moduleId?: string;
    tags?: string[];
    ownerId?: string;
    teamId?: string;
    dateRange?: {
      from?: string;
      to?: string;
    };
  };
};

export type DashboardWidget = {
  id: string;
  dashboardId: string;
  widgetType: WidgetType;
  title: string;
  config: DashboardWidgetConfig;
  layout: DashboardLayoutItem;
  enabled: boolean;
};

export type Dashboard = {
  id: string;
  name: string;
  isDefault: boolean;
  widgets: DashboardWidget[];
};
```

Widget data response types:

```ts
export type MetricCardData = {
  type: "metric_card";
  value: number;
  label?: string;
  trend?: {
    direction: "up" | "down" | "flat";
    percentage?: number;
  };
};

export type ChartSegment = {
  label: string;
  value: number;
};

export type DonutChartData = {
  type: "donut_chart";
  segments: ChartSegment[];
};

export type BarChartData = {
  type: "bar_chart";
  categories: ChartSegment[];
};

export type TableData = {
  type: "table";
  columns: Array<{
    key: string;
    label: string;
  }>;
  rows: Array<Record<string, unknown>>;
};

export type WidgetData =
  | MetricCardData
  | DonutChartData
  | BarChartData
  | TableData;
```

---

## Backend REST API

Implement these endpoints:

```txt
GET    /api/dashboard
PUT    /api/dashboard
POST   /api/dashboard/widgets/data
GET    /api/dashboard/widget-catalog
POST   /api/dashboard/reset
```

---

### GET `/api/dashboard`

Returns the current user's default dashboard.

If no dashboard exists, create one from default widgets.

Response:

```ts
{
  dashboard: Dashboard;
}
```

Rules:

- Do not trust client-provided user ID.
- Use the existing auth/session pattern.
- Return only dashboard data owned by the current user.

---

### PUT `/api/dashboard`

Updates dashboard widget layout/config.

Request:

```ts
{
  dashboardId: string;
  widgets: Array<{
    id: string;
    title: string;
    widgetType: WidgetType;
    config: DashboardWidgetConfig;
    layout: DashboardLayoutItem;
    enabled: boolean;
  }>;
}
```

Rules:

- Validate widget type against widget registry.
- Validate metric key against metric registry.
- Validate allowed visualization for metric.
- Do not trust client-provided user ID.
- Dashboard must belong to authenticated user.

---

### POST `/api/dashboard/widgets/data`

Batched widget data endpoint.

Request:

```ts
{
  widgets: Array<{
    id: string;
    widgetType: WidgetType;
    config: DashboardWidgetConfig;
  }>;
}
```

Response:

```ts
{
  results: Record<string, WidgetData>;
  errors?: Record<string, string>;
}
```

Rules:

- One widget failing must not break all widgets.
- Return partial results.
- Add clear error message per failed widget.
- Validate metric key and widget type.
- Check user permissions using existing auth/project access pattern if available.

---

### GET `/api/dashboard/widget-catalog`

Returns available widgets grouped by category.

Example response:

```ts
{
  categories: [
    {
      key: "test_inventory",
      label: "Test Inventory",
      widgets: [
        {
          metric: "test_case_count",
          defaultTitle: "Total Test Cases",
          widgetType: "metric_card",
          defaultSize: { w: 3, h: 2 },
          supportedWidgetTypes: ["metric_card"]
        }
      ]
    }
  ];
}
```

---

### POST `/api/dashboard/reset`

Resets current user's default dashboard to default widget layout.

Rules:

- Reset only the current user's dashboard.
- Recreate default widgets.
- Do not affect other dashboards or users.

---

## Backend Metric Registry

Create something like:

```txt
src/features/dashboard/server/metricRegistry.ts
```

Example:

```ts
export const metricRegistry = {
  test_case_count: {
    label: "Total Test Cases",
    allowedWidgetTypes: ["metric_card"],
    handler: getTestCaseCount,
  },
  automation_status_distribution: {
    label: "Automation Coverage",
    allowedWidgetTypes: ["donut_chart", "bar_chart"],
    handler: getAutomationStatusDistribution,
  },
  unmaintained_test_case_count: {
    label: "Unmaintained Test Cases",
    allowedWidgetTypes: ["metric_card", "table"],
    handler: getUnmaintainedTestCaseCount,
  },
};
```

Handlers should receive:

```ts
type MetricHandlerContext = {
  userId: string;
};

type MetricHandlerInput = {
  widgetType: WidgetType;
  filters?: DashboardWidgetConfig["filters"];
};
```

Handlers should return `WidgetData`.

If real tables/entities already exist, query them.

If not, return stub data and include TODO comments.

---

## Frontend Structure

Create feature folder:

```txt
src/features/dashboard/
  components/
    DashboardGrid.tsx
    DashboardPage.tsx
    WidgetShell.tsx
    WidgetPicker.tsx
    WidgetConfigPanel.tsx
    widgets/
      MetricCardWidget.tsx
      DonutChartWidget.tsx
      BarChartWidget.tsx
      TableWidget.tsx
  hooks/
    useDashboard.ts
    useWidgetData.ts
  types.ts
  widgetRegistry.ts
```

Adjust paths to match the existing project convention.

---

## Frontend Behavior

### DashboardGrid

Use `react-grid-layout`.

Requirements:

- Responsive layout.
- Drag and resize only in edit mode.
- Persist layout on save.
- Prefer explicit Save button first; autosave can be added later.
- Each grid item key must be widget ID.

Pseudo:

```tsx
<ResponsiveGridLayout
  layouts={{ lg: layout }}
  cols={{ lg: 12, md: 10, sm: 6 }}
  rowHeight={80}
  isDraggable={editMode}
  isResizable={editMode}
  onLayoutChange={handleLayoutChange}
>
  {widgets.filter(w => w.enabled).map(widget => (
    <div key={widget.id}>
      <WidgetShell widget={widget} editMode={editMode}>
        <ResolvedWidget widget={widget} />
      </WidgetShell>
    </div>
  ))}
</ResponsiveGridLayout>
```

---

### WidgetShell

Common wrapper for all widgets.

Should handle:

- Title
- Loading state
- Error state
- Edit button
- Remove/hide button
- Refresh action if easy
- Card styling using shadcn/ui

---

### WidgetPicker

Drawer or modal.

Should:

- Show widget catalog.
- Group widgets by category.
- Add widget with default layout/config.

Suggested categories:

```txt
Test Inventory
Automation
Maintenance
Sprint Planning
AI Quality
```

---

### WidgetConfigPanel

Allow:

- Rename title.
- Change project/module/tag/date filters if supported.
- Hide/remove widget.

Do not allow changing metric key after creation unless easy and safe.

---

## Frontend Widget Registry

Create:

```ts
export const widgetRegistry = {
  metric_card: MetricCardWidget,
  donut_chart: DonutChartWidget,
  bar_chart: BarChartWidget,
  table: TableWidget,
};
```

---

## Default Dashboard Layout

Use 12-column grid.

Suggested default:

```ts
[
  {
    title: "Total Test Cases",
    widgetType: "metric_card",
    metric: "test_case_count",
    layout: { x: 0, y: 0, w: 3, h: 2 }
  },
  {
    title: "Automation Coverage",
    widgetType: "donut_chart",
    metric: "automation_status_distribution",
    layout: { x: 3, y: 0, w: 3, h: 3 }
  },
  {
    title: "Unmaintained Test Cases",
    widgetType: "metric_card",
    metric: "unmaintained_test_case_count",
    layout: { x: 6, y: 0, w: 3, h: 2 }
  },
  {
    title: "Coverage Gaps",
    widgetType: "metric_card",
    metric: "coverage_gap_count",
    layout: { x: 9, y: 0, w: 3, h: 2 }
  },
  {
    title: "Test Cases by Module",
    widgetType: "bar_chart",
    metric: "test_cases_by_module",
    layout: { x: 0, y: 3, w: 6, h: 4 }
  },
  {
    title: "Upcoming Sprint Impact",
    widgetType: "table",
    metric: "upcoming_sprint_impact",
    layout: { x: 6, y: 3, w: 6, h: 4 }
  },
  {
    title: "Top Failed Search Queries",
    widgetType: "table",
    metric: "top_failed_search_queries",
    layout: { x: 0, y: 7, w: 6, h: 4 }
  }
]
```

---

## Validation

Use `zod` if already available.

Validate:

- Widget type
- Metric key
- Layout shape
- Config shape
- Dashboard ownership
- Allowed widget type per metric

---

## Error Handling

### Frontend

- If dashboard fetch fails, show retry state.
- If one widget data request fails, only that widget shows error.
- Dashboard layout should still render if some widget data fails.

### Backend

- Return partial widget data results.
- Avoid throwing entire batch if one widget is invalid.
- Log invalid widget config.
- Never trust client-provided user ID.

---

## Testing

Add tests based on existing project setup.

Minimum backend tests:

1. Metric registry rejects invalid metric key.
2. Metric registry rejects unsupported widget type.
3. Default dashboard creation returns expected widgets.
4. Widget data endpoint returns partial results when one widget fails.
5. `PUT /api/dashboard` cannot update another user's dashboard.
6. Widget config validation rejects malformed layout.

If frontend test setup exists:

1. Dashboard renders default widgets.
2. Edit mode enables drag/resize props.
3. Widget picker adds widget.
4. Rename updates widget title locally before save.

---

## Definition of Done

- Dashboard page works.
- Default dashboard is created for new user.
- User can add/remove widgets.
- User can drag/resize widgets.
- User can rename widget titles.
- User can save dashboard.
- Dashboard persists after refresh.
- Widget data loads through REST batch endpoint.
- Invalid widget config is rejected.
- No GraphQL added.
- No custom SQL/query builder added.
- TypeScript passes.
- Lint passes.
- Existing tests pass.
- New relevant tests added.

---

## Implementation Approach

Before coding:

1. Inspect existing project structure.
2. Identify auth/session pattern.
3. Identify database/migration pattern.
4. Identify existing API route conventions.
5. Identify existing UI component conventions.
6. Identify existing test setup.
7. Produce a short implementation plan.

Then implement in small steps:

1. Shared types.
2. Database migration/model.
3. Default dashboard factory.
4. Metric registry and stub handlers.
5. REST endpoints.
6. Frontend dashboard page.
7. Grid layout.
8. Widget picker/config panel.
9. Tests.
10. Cleanup and documentation.

---

## Constraints

- Keep implementation simple.
- Prefer explicit code over clever abstraction.
- Do not introduce GraphQL.
- Do not introduce a BI/query-builder system.
- Do not add large infrastructure.
- Use existing project conventions where possible.
- If a real metric source is unclear, stub the metric with TODO and stable contract.

---

## Suggested Codex Execution Prompt

Use this before implementation:

```txt
Read this plan. First inspect the repository and produce an implementation plan based on the existing structure. Do not edit files yet. Identify the API style, database/migration tool, auth pattern, UI conventions, and test setup. Then propose the exact files to create or modify.
```

After the plan looks reasonable, use:

```txt
Proceed with implementation in small steps. After each major step, run relevant typecheck/lint/tests if available.
```
