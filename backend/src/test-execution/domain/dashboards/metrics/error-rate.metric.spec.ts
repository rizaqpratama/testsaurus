import { calculationBounds } from '@testsaurus/shared';
import { randomUUID } from 'crypto';
import { Scope } from '../../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../dashboard-access.policy';
import { WidgetRegistry } from '../widget.registry';
import { ErrorRateMetric } from './error-rate.metric';
describe('Error Rate metric registration and adaptation', () => {
  let registry: WidgetRegistry, metric: ErrorRateMetric, reader: any;
  const access = {
    userId: 1,
    scopes: new Set([Scope.READ_TEST_RUNS]),
    allScopes: false,
  };
  const snapshot = {
    snapshotId: 2,
    calculatedAt: '2026-10-01T00:10:00Z',
    selectedRunCount: 4,
    contributingRunCount: 0,
    executedCount: 0,
    failedCount: 0,
    errorCount: 0,
    failureRate: null,
  };
  beforeEach(() => {
    registry = new WidgetRegistry(new DashboardAccessPolicy({} as any));
    reader = {
      errorRateHistory: vi.fn().mockResolvedValue({
        latest: snapshot,
        latestOverall: snapshot,
        points: [{ ...snapshot, snapshotId: 1, failureRate: 50 }, snapshot],
      }),
    };
    metric = new ErrorRateMetric(registry, reader);
    metric.onModuleInit();
  });
  it('adapts the latest overall snapshot independently of the selected period', async () => {
    reader.errorRateHistory.mockResolvedValue({
      latest: null,
      points: [],
      latestOverall: { ...snapshot, snapshotId: 9, failureRate: 42 },
    });
    const result = await metric.evaluate(
      { period: { kind: 'last_days', days: 30 } },
      7,
    );
    if (result.kind !== 'automation_report') throw new Error('Expected report');
    expect(result.report).toMatchObject({ snapshotId: 9, failureRate: 42 });
  });
  it('preserves a null latest snapshot instead of taking an older numeric value', async () => {
    const result = await metric.evaluate(
      { period: { kind: 'last_days', days: 30 } },
      7,
    );
    expect(result.kind).toBe('automation_report');
    if (result.kind === 'automation_report')
      expect(result.report).toMatchObject({
        snapshotId: 2,
        failureRate: null,
        selectedRunCount: 4,
        availability: 'no_eligible_results',
      });
  });
  it('uses one canonical saved report across every supported view and denies before reads', async () => {
    const def = registry.catalog(access)[0];
    expect(def.views).toEqual(['number', 'line', 'bar', 'table']);
    const widgets = def.views.map((viewKey) => ({
      ...def.defaultWidget,
      id: randomUUID(),
      viewKey,
    }));
    const results = await registry.batch(widgets, 7, access);
    expect(reader.errorRateHistory).toHaveBeenCalledTimes(1);
    expect(Object.values(results).every((r) => r.status === 'ready')).toBe(
      true,
    );
    reader.errorRateHistory.mockClear();
    expect(registry.catalog({ ...access, scopes: new Set() })).toEqual([]);
    const denied = await registry.batch([widgets[0]], 7, {
      ...access,
      scopes: new Set(),
    });
    expect(denied[widgets[0].id].status).toBe('forbidden');
    expect(reader.errorRateHistory).not.toHaveBeenCalled();
  });
  it('makes starter layouts explicit, fresh, and compatible with saved period config', () => {
    const first = registry.starterWidgets(),
      second = registry.starterWidgets();
    expect(first[0].metricKey).toBe('automation_error_rate');
    expect(first[0].id).not.toBe(second[0].id);
    expect(first[0].metricConfig).toEqual({
      period: { kind: 'last_days', days: 30 },
    });
  });
  it('bounds period config and rejects execution filters for this special metric', async () => {
    const widget = {
      ...registry.catalog(access)[0].defaultWidget,
      id: randomUUID(),
      metricConfig: { period: { kind: 'last_days', days: 397 } },
    };
    await expect(registry.validate(widget, 7, access)).rejects.toThrow(
      'period',
    );
    widget.metricConfig = {
      period: { kind: 'last_days', days: 30 },
      testRunIds: [1],
    } as any;
    await expect(registry.validate(widget, 7, access)).rejects.toThrow(
      'only supports',
    );
    expect(
      calculationBounds(
        { kind: 'last_days', days: 30 },
        new Date('2026-10-07T12:00:00Z'),
      ),
    ).toEqual({
      from: '2026-09-07T12:00:00.000Z',
      to: '2026-10-07T12:00:00.000Z',
    });
    expect(() =>
      calculationBounds({
        kind: 'custom',
        from: '2026-02-30T00:00:00Z',
        to: '2026-03-04T00:00:00Z',
      }),
    ).toThrow();
  });
});
