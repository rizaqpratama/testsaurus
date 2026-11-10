import { describe, expect, it, vi } from 'vitest';
import { Scope } from '../../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../dashboard-access.policy';
import { WidgetRegistry } from '../widget.registry';
import { FailureTrendsMetric } from './failure-trends.metric';
import { parseFailureTrendConfig } from './failure-trends.service';

describe('Failure Trends metric', () => {
  it('requires both test-case and test-run read scopes for both widgets', async () => {
    const registry = new WidgetRegistry(new DashboardAccessPolicy({} as any));
    const service = { trend: vi.fn().mockResolvedValue({ days: [] }), ranking: vi.fn().mockResolvedValue({ rows: [] }) };
    new FailureTrendsMetric(registry, service as any).onModuleInit();
    const full = { userId: 1, scopes: new Set([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]), allScopes: false };
    const widgets = registry.catalog(full).map((entry, index) => ({ ...entry.defaultWidget, id: `00000000-0000-4000-8000-00000000000${index + 1}` }));
    expect(widgets).toHaveLength(2);
    for (const scopes of [[], [Scope.READ_TEST_CASES], [Scope.READ_TEST_RUNS]]) {
      const denied = { ...full, scopes: new Set(scopes) };
      expect(registry.catalog(denied)).toEqual([]);
      const results = await registry.batch(widgets, 4, denied);
      expect(Object.values(results).every((result) => result.status === 'forbidden')).toBe(true);
    }
    expect(service.trend).not.toHaveBeenCalled();
    const allowed = await registry.batch(widgets, 4, full);
    expect(Object.values(allowed).every((result) => result.status === 'ready')).toBe(true);
    expect(service.trend).toHaveBeenCalled();
    expect(service.ranking).toHaveBeenCalled();
  });

  it('validates independent period and ranking sort without Error Rate settings', () => {
    expect(parseFailureTrendConfig({ period: { kind: 'last_days', days: 30 } }, false)).toMatchObject({ period: { days: 30 } });
    expect(() => parseFailureTrendConfig({ period: { kind: 'last_days', days: 367 } }, false)).toThrow();
    expect(() => parseFailureTrendConfig({ period: { kind: 'last_days', days: 30 }, sortBy: 'failure_count' }, false)).toThrow();
    expect(() => parseFailureTrendConfig({ period: { kind: 'last_days', days: 30 }, sortBy: 'bad' }, true)).toThrow();
    expect(() => parseFailureTrendConfig({ period: { kind: 'last_days', days: 30 }, selectedRunIds: [1] }, true)).toThrow();
  });
});
