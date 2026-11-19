import { Injectable, OnModuleInit } from '@nestjs/common';
import type { WidgetData } from '@testsaurus/shared';
import { Scope } from '../../../../identity/public/scopes';
import { WidgetRegistry } from '../widget.registry';
import { FailureTrendsService, parseFailureTrendConfig } from './failure-trends.service';

@Injectable()
export class FailureTrendsMetric implements OnModuleInit {
  constructor(private readonly registry: WidgetRegistry, private readonly service: FailureTrendsService) {}
  onModuleInit() {
    const common = { metricVersion: 1, requiredScopes: [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS] };
    const layout = { desktop: { x: 6, y: 4, w: 6, h: 4 }, tablet: { x: 0, y: 12, w: 6, h: 4 }, mobile: { x: 0, y: 12, w: 1, h: 4 } };
    this.registry.register({
      catalog: { ...common, metricKey: 'failure_trend_over_time', label: 'Failure Trend Over Time', views: ['line', 'bar', 'table'],
        defaultWidget: { metricKey: 'failure_trend_over_time', metricVersion: 1, metricConfig: { period: { kind: 'last_days', days: 30 } },
          viewKey: 'line', viewVersion: 1, viewConfig: { measure: 'failure_percentage' }, title: 'Failure Trend Over Time', hidden: false, layouts: layout } },
      validate: async (config) => { parseFailureTrendConfig(config, false); },
      evaluate: (config, projectId) => this.trend(config, projectId),
    });
    this.registry.register({
      catalog: { ...common, metricKey: 'recurring_failure_ranking', label: 'Recurring Failures', views: ['bar', 'table'],
        defaultWidget: { metricKey: 'recurring_failure_ranking', metricVersion: 1,
          metricConfig: { period: { kind: 'last_days', days: 30 }, sortBy: 'failure_count' },
          viewKey: 'bar', viewVersion: 1, viewConfig: { measure: 'failure_count' }, title: 'Recurring Failures', hidden: false,
          layouts: { desktop: { x: 0, y: 8, w: 6, h: 4 }, tablet: { x: 0, y: 16, w: 6, h: 4 }, mobile: { x: 0, y: 16, w: 1, h: 4 } } } },
      validate: async (config) => { parseFailureTrendConfig(config, true); },
      evaluate: (config, projectId) => this.ranking(config, projectId),
    });
  }
  private async trend(config: Record<string, unknown>, projectId: number): Promise<WidgetData> {
    const parsed = parseFailureTrendConfig(config, false);
    return { kind: 'failure_trend', series: await this.service.trend(projectId, parsed.period) };
  }
  private async ranking(config: Record<string, unknown>, projectId: number): Promise<WidgetData> {
    const parsed = parseFailureTrendConfig(config, true);
    return { kind: 'recurring_failures', ranking: await this.service.ranking(projectId, parsed.period, parsed.sortBy) };
  }
}
