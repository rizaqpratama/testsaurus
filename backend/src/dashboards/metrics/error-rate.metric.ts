import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import {
  calculationBounds,
  type CalculationPeriod,
  type WidgetData,
} from '@testsaurus/shared';
import { Scope } from '../../identity/public/scopes';
import { AutomationErrorRateFacade } from '../../test-execution/public/automation-error-rate.facade';
import { WidgetRegistry } from '../widget.registry';
@Injectable()
export class ErrorRateMetric implements OnModuleInit {
  constructor(
    private readonly registry: WidgetRegistry,
    private readonly errorRates: AutomationErrorRateFacade,
  ) {}
  onModuleInit() {
    this.registry.register({
      catalog: {
        metricKey: 'automation_error_rate',
        metricVersion: 1,
        label: 'Error Rate',
        requiredScopes: [Scope.READ_TEST_RUNS],
        views: ['number', 'line', 'bar', 'table'],
        defaultWidget: {
          metricKey: 'automation_error_rate',
          metricVersion: 1,
          metricConfig: { period: { kind: 'last_days', days: 30 } },
          viewKey: 'number',
          viewVersion: 1,
          viewConfig: {},
          title: 'Error Rate',
          hidden: false,
          layouts: {
            desktop: { x: 0, y: 0, w: 6, h: 4 },
            tablet: { x: 0, y: 0, w: 6, h: 4 },
            mobile: { x: 0, y: 0, w: 1, h: 4 },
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
    if (Object.keys(config).some((k) => k !== 'period'))
      throw new BadRequestException(
        'Error Rate only supports calculation-period configuration',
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
    const history = await this.errorRates.errorRateHistory(projectId, this.bounds(config));
    const latest = history.latestOverall;
    return {
      kind: 'automation_report',
      history,
      report: latest
        ? {
            ...latest,
            availability:
              latest.failureRate === null ? 'no_eligible_results' : 'ready',
            message:
              latest.failureRate === null
                ? 'The latest saved calculation has no eligible results.'
                : undefined,
          }
        : {
            snapshotId: null,
            availability: 'awaiting_refresh',
            selectedRunCount: 0,
            contributingRunCount: 0,
            executedCount: 0,
            failedCount: 0,
            errorCount: 0,
            failureRate: null,
            calculatedAt: null,
            message: 'No saved calculation yet.',
          },
    };
  }
}
