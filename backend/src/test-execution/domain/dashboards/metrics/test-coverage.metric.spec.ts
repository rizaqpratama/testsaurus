import { describe, expect, it, vi } from 'vitest';
import { Scope } from '../../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../dashboard-access.policy';
import { WidgetRegistry } from '../widget.registry';
import { TestCoverageMetric } from './test-coverage.metric';

describe('Test Coverage metric authorization and saved source', () => {
  const setup = () => {
    const policy = new DashboardAccessPolicy({} as any);
    const registry = new WidgetRegistry(policy);
    const reader = {
      history: vi.fn().mockResolvedValue({ points: [], latest: null }),
    };
    new TestCoverageMetric(registry, reader as any).onModuleInit();
    const widget = {
      ...registry.catalog({
        userId: 1,
        scopes: new Set([Scope.READ_TEST_CASES]),
        allScopes: false,
      })[0].defaultWidget,
      id: '00000000-0000-4000-8000-000000000001',
    };
    return { registry, reader, widget };
  };

  it('requires READ_TEST_CASES to discover and evaluate saved coverage', async () => {
    const { registry, reader, widget } = setup();
    const denied = { userId: 1, scopes: new Set<string>(), allScopes: false };
    expect(registry.catalog(denied)).toEqual([]);
    expect((await registry.batch([widget], 4, denied))[widget.id].status).toBe(
      'forbidden',
    );
    expect(reader.history).not.toHaveBeenCalled();
    const allowed = { ...denied, scopes: new Set([Scope.READ_TEST_CASES]) };
    expect(
      (await registry.batch([widget], 4, allowed))[widget.id],
    ).toMatchObject({
      status: 'ready',
      data: { kind: 'test_coverage', history: { latest: null } },
    });
    expect(reader.history).toHaveBeenCalledWith(
      4,
      expect.objectContaining({
        from: expect.any(String),
        to: expect.any(String),
      }),
    );
  });

  it('rejects unsupported dimensions rather than silently returning project totals', async () => {
    const { registry, widget } = setup();
    const allowed = {
      userId: 1,
      scopes: new Set([Scope.READ_TEST_CASES]),
      allScopes: false,
    };
    await expect(
      registry.validate(
        {
          ...widget,
          metricConfig: {
            ...widget.metricConfig,
            tagId: 12,
          },
        },
        4,
        allowed,
      ),
    ).rejects.toThrow('only supports a snapshot period');
  });
});
