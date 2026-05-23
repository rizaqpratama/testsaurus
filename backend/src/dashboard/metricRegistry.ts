import { MetricKey, WidgetType } from '@testsaurus/shared';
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