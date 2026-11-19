import { describe, expect, it, vi } from 'vitest';
import { Scope } from '../../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../dashboard-access.policy';
import { WidgetRegistry } from '../widget.registry';
import { TestCaseHealthMetric } from './test-case-health.metric';

describe('Test Case Health metric access', () => {
  it('requires both case and run read scopes before evaluation', async () => {
    const registry = new WidgetRegistry(new DashboardAccessPolicy({} as any));
    const health = { summary: vi.fn().mockResolvedValue({ counts: {} }) };
    new TestCaseHealthMetric(registry, health as any).onModuleInit();
    const full = { userId: 1, scopes: new Set([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]), allScopes: false };
    const widget = { ...registry.catalog(full)[0].defaultWidget, id: '00000000-0000-4000-8000-000000000001' };
    for (const scopes of [[], [Scope.READ_TEST_CASES], [Scope.READ_TEST_RUNS]]) {
      const denied = { ...full, scopes: new Set(scopes) };
      expect(registry.catalog(denied)).toEqual([]);
      expect((await registry.batch([widget], 4, denied))[widget.id].status).toBe('forbidden');
    }
    expect(health.summary).not.toHaveBeenCalled();
    expect((await registry.batch([widget], 4, full))[widget.id].status).toBe('ready');
    expect(health.summary).toHaveBeenCalledWith(4, { historyWindowSize: 10, recencyDays: 30 });
  });
});
