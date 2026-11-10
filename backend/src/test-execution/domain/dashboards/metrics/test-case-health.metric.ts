import { Injectable, OnModuleInit } from '@nestjs/common';
import type { WidgetData } from '@testsaurus/shared';
import { Scope } from '../../../../identity/public/scopes';
import { WidgetRegistry } from '../widget.registry';
import { parseHealthConfig, TestCaseHealthService } from './test-case-health.service';

@Injectable()
export class TestCaseHealthMetric implements OnModuleInit {
  constructor(private readonly registry: WidgetRegistry, private readonly health: TestCaseHealthService) {}
  onModuleInit() {
    this.registry.register({
      catalog: {
        metricKey: 'test_case_health_states', metricVersion: 1, label: 'Test Case Health',
        requiredScopes: [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS],
        views: ['bar', 'table', 'pie', 'donut'],
        defaultWidget: {
          metricKey: 'test_case_health_states', metricVersion: 1,
          metricConfig: { historyWindowSize: 10, recencyDays: 30 },
          viewKey: 'bar', viewVersion: 1, viewConfig: {}, title: 'Test Case Health', hidden: false,
          layouts: {
            desktop: { x: 0, y: 4, w: 6, h: 4 },
            tablet: { x: 0, y: 8, w: 6, h: 4 },
            mobile: { x: 0, y: 8, w: 1, h: 4 },
          },
        },
      },
      validate: async (config) => { parseHealthConfig(config); },
      evaluate: (config, projectId) => this.evaluate(config, projectId),
    });
  }
  async evaluate(config: Record<string, unknown>, projectId: number): Promise<WidgetData> {
    return { kind: 'test_case_health', summary: await this.health.summary(projectId, parseHealthConfig(config)) };
  }
}
