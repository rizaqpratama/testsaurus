# Phase 2: Metric Registry & Stub Handlers

## Goal
Build the metric registry that maps `MetricKey` → data handler, with stable response contracts. All handlers start as stubs with TODO comments — real data sources will be connected later.

## Steps

### 2.1 Metric Handler Types
**File:** `backend/src/dashboard/types.ts`

```ts
import { WidgetData, WidgetType, MetricKey } from '../../../shared/types/dashboard';

export type MetricHandlerContext = {
  userId: string;
};

export type MetricHandlerInput = {
  widgetType: WidgetType;
  filters?: {
    projectId?: string;
    moduleId?: string;
    tags?: string[];
    ownerId?: string;
    teamId?: string;
    dateRange?: { from?: string; to?: string };
  };
};

export type MetricHandler = (
  ctx: MetricHandlerContext,
  input: MetricHandlerInput
) => Promise<WidgetData>;
```

### 2.2 Stub Data Generators
**File:** `backend/src/dashboard/stubs.ts`

Create stable stub responses for all 7 metrics. Each stub returns realistic-looking dummy data that matches the `WidgetData` contract exactly. Include `// TODO: connect to real data source` comment in each function.

Stubs to implement:
- `stubTestCaseCount()` → `MetricCardData` with value 12847
- `stubAutomationStatusDistribution()` → `DonutChartData` with segments: Automated (42%), Manual (35%), Deprecated (23%)
- `stubUnmaintainedTestCaseCount()` → `MetricCardData` with value 234
- `stubCoverageGapCount()` → `MetricCardData` with value 18
- `stubTestCasesByModule()` → `BarChartData` with 6 module categories
- `stubUpcomingSprintImpact()` → `TableData` with columns: Module, Pending, Failed, Blocked; 5 rows
- `stubTopFailedSearchQueries()` → `TableData` with columns: Query, Failures, LastFailed; 8 rows

### 2.3 Metric Registry
**File:** `backend/src/dashboard/metricRegistry.ts`

```ts
import { MetricKey, WidgetType } from '../../../shared/types/dashboard';
import { MetricHandler } from './types';
import * as stubs from './stubs';

type MetricDefinition = {
  label: string;
  allowedWidgetTypes: WidgetType[];
  handler: MetricHandler;
};

export const metricRegistry: Record<MetricKey, MetricDefinition> = {
  test_case_count: {
    label: 'Total Test Cases',
    allowedWidgetTypes: ['metric_card'],
    handler: stubs.stubTestCaseCount,
  },
  automation_status_distribution: {
    label: 'Automation Coverage',
    allowedWidgetTypes: ['donut_chart', 'bar_chart'],
    handler: stubs.stubAutomationStatusDistribution,
  },
  unmaintained_test_case_count: {
    label: 'Unmaintained Test Cases',
    allowedWidgetTypes: ['metric_card', 'table'],
    handler: stubs.stubUnmaintainedTestCaseCount,
  },
  coverage_gap_count: {
    label: 'Coverage Gaps',
    allowedWidgetTypes: ['metric_card'],
    handler: stubs.stubCoverageGapCount,
  },
  test_cases_by_module: {
    label: 'Test Cases by Module',
    allowedWidgetTypes: ['bar_chart', 'table'],
    handler: stubs.stubTestCasesByModule,
  },
  upcoming_sprint_impact: {
    label: 'Upcoming Sprint Impact',
    allowedWidgetTypes: ['table', 'bar_chart'],
    handler: stubs.stubUpcomingSprintImpact,
  },
  top_failed_search_queries: {
    label: 'Top Failed Search Queries',
    allowedWidgetTypes: ['table'],
    handler: stubs.stubTopFailedSearchQueries,
  },
};

export function getMetricDefinition(metric: MetricKey): MetricDefinition | undefined {
  return metricRegistry[metric];
}

export function isWidgetTypeAllowed(metric: MetricKey, widgetType: WidgetType): boolean {
  return metricRegistry[metric]?.allowedWidgetTypes.includes(widgetType) ?? false;
}

export function getAllMetricKeys(): MetricKey[] {
  return Object.keys(metricRegistry) as MetricKey[];
}
```

### 2.4 Widget Catalog Data
**File:** `backend/src/dashboard/widgetCatalog.ts`

Static data for `GET /api/v1/dashboard/widget-catalog`:

```ts
import { MetricKey, WidgetType } from '../../../shared/types/dashboard';

type CatalogWidget = {
  metric: MetricKey;
  defaultTitle: string;
  widgetType: WidgetType;
  defaultSize: { w: number; h: number };
  supportedWidgetTypes: WidgetType[];
};

type CatalogCategory = {
  key: string;
  label: string;
  widgets: CatalogWidget[];
};

export const widgetCatalog: CatalogCategory[] = [
  {
    key: 'test_inventory',
    label: 'Test Inventory',
    widgets: [
      {
        metric: 'test_case_count',
        defaultTitle: 'Total Test Cases',
        widgetType: 'metric_card',
        defaultSize: { w: 3, h: 2 },
        supportedWidgetTypes: ['metric_card'],
      },
    ],
  },
  {
    key: 'automation',
    label: 'Automation',
    widgets: [
      {
        metric: 'automation_status_distribution',
        defaultTitle: 'Automation Coverage',
        widgetType: 'donut_chart',
        defaultSize: { w: 3, h: 3 },
        supportedWidgetTypes: ['donut_chart', 'bar_chart'],
      },
    ],
  },
  {
    key: 'maintenance',
    label: 'Maintenance',
    widgets: [
      {
        metric: 'unmaintained_test_case_count',
        defaultTitle: 'Unmaintained Test Cases',
        widgetType: 'metric_card',
        defaultSize: { w: 3, h: 2 },
        supportedWidgetTypes: ['metric_card', 'table'],
      },
      {
        metric: 'coverage_gap_count',
        defaultTitle: 'Coverage Gaps',
        widgetType: 'metric_card',
        defaultSize: { w: 3, h: 2 },
        supportedWidgetTypes: ['metric_card'],
      },
    ],
  },
  {
    key: 'sprint_planning',
    label: 'Sprint Planning',
    widgets: [
      {
        metric: 'test_cases_by_module',
        defaultTitle: 'Test Cases by Module',
        widgetType: 'bar_chart',
        defaultSize: { w: 6, h: 4 },
        supportedWidgetTypes: ['bar_chart', 'table'],
      },
      {
        metric: 'upcoming_sprint_impact',
        defaultTitle: 'Upcoming Sprint Impact',
        widgetType: 'table',
        defaultSize: { w: 6, h: 4 },
        supportedWidgetTypes: ['table', 'bar_chart'],
      },
    ],
  },
  {
    key: 'ai_quality',
    label: 'AI Quality',
    widgets: [
      {
        metric: 'top_failed_search_queries',
        defaultTitle: 'Top Failed Search Queries',
        widgetType: 'table',
        defaultSize: { w: 6, h: 4 },
        supportedWidgetTypes: ['table'],
      },
    ],
  },
];
```

## Verification
- [ ] `npx tsc --noEmit` passes in `backend/`
- [ ] All 7 metric keys are registered
- [ ] `isWidgetTypeAllowed` rejects invalid combinations
- [ ] Each stub returns the correct `WidgetData` subtype