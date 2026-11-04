import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import {
  calculationBounds,
  type CalculationPeriod,
  type WidgetData,
} from '@testsaurus/shared';
import { CoverageReportingReader } from '../../coverage-reporting/coverage-reporting.reader';
import { Scope } from '../../identity/public/scopes';
import { WidgetRegistry } from '../widget.registry';

@Injectable()
export class TestCoverageMetric implements OnModuleInit {
  constructor(
    private readonly registry: WidgetRegistry,
    private readonly reader: CoverageReportingReader,
  ) {}
  onModuleInit() {
    this.registry.register({
      catalog: {
        metricKey: 'test_coverage',
        metricVersion: 1,
        label: 'Test Coverage',
        requiredScopes: [Scope.READ_TEST_CASES],
        views: ['number', 'pie', 'donut', 'line', 'bar', 'table'],
        defaultWidget: {
          metricKey: 'test_coverage',
          metricVersion: 1,
          metricConfig: { period: { kind: 'last_days', days: 30 } },
          viewKey: 'number',
          viewVersion: 1,
          viewConfig: {},
          title: 'Test Coverage',
          hidden: false,
          layouts: {
            desktop: { x: 6, y: 0, w: 6, h: 4 },
            tablet: { x: 0, y: 4, w: 6, h: 4 },
            mobile: { x: 0, y: 4, w: 1, h: 4 },
          },
        },
      },
      validate: async (config) => {
        this.bounds(config);
      },
      evaluate: (config, projectId) => this.evaluate(config, projectId),
    });
  }
  private bounds(config: Record<string, unknown>) {
    if (Object.keys(config).some((key) => key !== 'period'))
      throw new BadRequestException(
        'Test Coverage only supports a snapshot period',
      );
    try {
      return calculationBounds(config.period as CalculationPeriod);
    } catch (e) {
      throw new BadRequestException(e.message);
    }
  }
  async evaluate(
    config: Record<string, unknown>,
    projectId: number,
  ): Promise<WidgetData> {
    return {
      kind: 'test_coverage',
      history: await this.reader.history(projectId, this.bounds(config)),
    };
  }
}
