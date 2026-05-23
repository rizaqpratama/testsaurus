import {
  MetricCardData,
  DonutChartData,
  BarChartData,
  TableData,
} from '@testsaurus/shared';
import { MetricHandlerContext, MetricHandlerInput } from './types';

export async function stubTestCaseCount(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<MetricCardData> {
  // TODO: connect to real data source
  return {
    type: 'metric_card',
    value: 12847,
    label: 'Total Test Cases',
  };
}

export async function stubAutomationStatusDistribution(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<DonutChartData> {
  // TODO: connect to real data source
  return {
    type: 'donut_chart',
    segments: [
      { label: 'Automated', value: 42 },
      { label: 'Manual', value: 35 },
      { label: 'Deprecated', value: 23 },
    ],
  };
}

export async function stubUnmaintainedTestCaseCount(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<MetricCardData> {
  // TODO: connect to real data source
  return {
    type: 'metric_card',
    value: 234,
    label: 'Unmaintained Test Cases',
  };
}

export async function stubCoverageGapCount(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<MetricCardData> {
  // TODO: connect to real data source
  return {
    type: 'metric_card',
    value: 18,
    label: 'Coverage Gaps',
  };
}

export async function stubTestCasesByModule(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<BarChartData> {
  // TODO: connect to real data source
  return {
    type: 'bar_chart',
    categories: [
      { label: 'Authentication', value: 312 },
      { label: 'Payments', value: 278 },
      { label: 'Notifications', value: 195 },
      { label: 'Reporting', value: 164 },
      { label: 'API Gateway', value: 143 },
      { label: 'Admin Console', value: 97 },
    ],
  };
}

export async function stubUpcomingSprintImpact(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<TableData> {
  // TODO: connect to real data source
  return {
    type: 'table',
    columns: [
      { key: 'module', label: 'Module' },
      { key: 'pending', label: 'Pending' },
      { key: 'failed', label: 'Failed' },
      { key: 'blocked', label: 'Blocked' },
    ],
    rows: [
      { module: 'Authentication', pending: 12, failed: 3, blocked: 2 },
      { module: 'Payments', pending: 8, failed: 5, blocked: 1 },
      { module: 'Notifications', pending: 6, failed: 2, blocked: 4 },
      { module: 'Reporting', pending: 4, failed: 1, blocked: 3 },
      { module: 'API Gateway', pending: 9, failed: 4, blocked: 2 },
    ],
  };
}

export async function stubTopFailedSearchQueries(
  _ctx: MetricHandlerContext,
  _input: MetricHandlerInput,
): Promise<TableData> {
  // TODO: connect to real data source
  return {
    type: 'table',
    columns: [
      { key: 'query', label: 'Query' },
      { key: 'failures', label: 'Failures' },
      { key: 'lastFailed', label: 'LastFailed' },
    ],
    rows: [
      { query: 'login flow edge cases', failures: 14, lastFailed: '2025-05-22' },
      { query: 'payment retry logic', failures: 11, lastFailed: '2025-05-21' },
      { query: 'notification delivery status', failures: 9, lastFailed: '2025-05-20' },
      { query: 'report export timeout', failures: 8, lastFailed: '2025-05-22' },
      { query: 'api rate limiting', failures: 7, lastFailed: '2025-05-19' },
      { query: 'admin role permissions', failures: 6, lastFailed: '2025-05-18' },
      { query: 'webhook delivery order', failures: 5, lastFailed: '2025-05-21' },
      { query: 'search index freshness', failures: 4, lastFailed: '2025-05-17' },
    ],
  };
}