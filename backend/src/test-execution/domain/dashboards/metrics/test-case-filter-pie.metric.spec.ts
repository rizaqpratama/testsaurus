import type { DashboardWidget } from '@testsaurus/shared';
import { randomUUID } from 'crypto';
import type { DataSource } from 'typeorm';
import { createCatalogReviewDependencies } from '../../../../../test/fixtures/catalog-review.fixture';
import { Scope } from '../../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../dashboard-access.policy';
import { restoreDashboardBackup } from '../dashboard-backup';
import { WidgetRegistry } from '../widget.registry';
import { parseFilterPieConfig, TestCaseFilterPieMetric } from './test-case-filter-pie.metric';

const segment = (extra = {}) => ({ id: 'first', label: 'First', filter: {}, ...extra });

describe('Pie Chart configuration', () => {
  it('accepts empty and complete picker filters and 1–10 stable segments', () => {
    const config = { segments: [segment({ filter: {
      q: '', status: ['draft', 'active', 'deprecated'], priority: ['low', 'medium', 'high', 'critical'],
      coverage: ['manual', 'auto', 'modified', 'stale', 'skipped', 'other'],
      tags: ['Smoke'], metadata: [{ key: 'browser', value: 'Chrome' }],
    } })] };
    expect(parseFilterPieConfig(config)).toEqual(config);
    expect(parseFilterPieConfig({ segments: Array.from({ length: 10 }, (_, i) => segment({ id: String(i) })) }).segments).toHaveLength(10);
    expect(parseFilterPieConfig({ segments: [segment({ label: 'a'.repeat(80) })] }).segments[0].label).toHaveLength(80);
  });

  it.each([
    null, [], {}, { segments: [] }, { segments: 'wrong' },
    { segments: Array.from({ length: 11 }, (_, i) => segment({ id: String(i) })) },
    { segments: [segment(), segment()] },
    ...[undefined, null, 1, '', ' ', ' id ', 'a'.repeat(81)].map(id => ({ segments: [segment({ id })] })),
    ...[undefined, null, 1, '', ' ', 'a'.repeat(81)].map(label => ({ segments: [segment({ label })] })),
    ...[undefined, null, [], 'bad', { projectId: 2 }, { folderId: 1 }, { isEmbedded: false },
      { q: 2 }, { status: 'active' }, { status: ['invalid'] }, { priority: ['urgent'] },
      { coverage: ['automated'] }, { tags: [1] }, { tags: null },
      { metadata: {} }, { metadata: [null] }, { metadata: [{ key: 'k' }] },
      { metadata: [{ key: 1, value: 'v' }] }, { metadata: [{ key: 'k', value: 'v', extra: 1 }] },
    ].map(filter => ({ segments: [segment({ filter })] })),
    { segments: [null] }, { segments: [segment({ extra: true })] },
    { segments: [segment()], projectId: 2 },
  ])('rejects malformed configuration %#', (config) => {
    expect(() => parseFilterPieConfig(config)).toThrow('Invalid Pie Chart');
  });
});

describe('Pie Chart registry integration', () => {
  let registry: WidgetRegistry;
  let metric: TestCaseFilterPieMetric;
  let widget: DashboardWidget;
  const query = vi.fn();
  const transaction = vi.fn();
  const access = { userId: 1, allScopes: false, scopes: new Set([Scope.READ_TEST_CASES]) };
  const denied = { ...access, scopes: new Set<string>() };
  beforeEach(() => {
    query.mockReset().mockResolvedValue([{ total: 0 }]);
    transaction.mockReset().mockImplementation(async (_isolation, run) => run({ query }));
    registry = new WidgetRegistry(new DashboardAccessPolicy({} as any));
    metric = new TestCaseFilterPieMetric(registry, { transaction } as unknown as DataSource,
      ...createCatalogReviewDependencies({ query } as any, { current: () => ({}), within: (_scope, operation) => operation() } as any));
    metric.onModuleInit();
    widget = { ...structuredClone(registry.catalog(access)[0].defaultWidget), id: randomUUID() };
  });

  it('offers only pie v1 and checks permissions before accessing test cases', async () => {
    expect(registry.catalog(access)[0]).toMatchObject({ metricKey: 'test_case_filter_pie', metricVersion: 1, label: 'Pie Chart', views: ['pie'] });
    expect(registry.catalog(denied)).toEqual([]);
    expect((await registry.batch([widget], 1, denied))[widget.id].status).toBe('forbidden');
    await expect(registry.validateSave([widget], [], 1, denied)).rejects.toThrow('restricted');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('validates before saving or querying and isolates malformed neighbors', async () => {
    const malformed = { ...widget, id: randomUUID(), metricConfig: { segments: [segment({ filter: { projectId: 2 } })] } };
    await expect(registry.validateSave([malformed], [], 1, access)).rejects.toThrow('Invalid Pie Chart');
    await expect(metric.evaluate(malformed.metricConfig, 1)).rejects.toThrow('Invalid Pie Chart');
    expect(transaction).not.toHaveBeenCalled();
    const result = await registry.batch([malformed, widget], 1, access);
    expect(result[malformed.id].status).toBe('error');
    expect(result[widget.id]).toMatchObject({ status: 'ready', data: { categories: [{ key: 'all-test-cases', value: 0 }] } });
    expect(query).toHaveBeenCalledTimes(1);
    await expect(registry.validate({ ...widget, viewKey: 'bar' }, 1, access)).rejects.toThrow('Unsupported');
  });

  it('preserves configured order and independently counts overlapping segments in one snapshot', async () => {
    query.mockResolvedValueOnce([{ total: '30' }]).mockResolvedValueOnce([{ total: '70' }]);
    const result = await metric.evaluate({ segments: [segment({ id: 'z' }), segment({ id: 'a', label: 'Second' })] }, 42);
    expect(result).toEqual({ kind: 'category_series', categories: [
      { key: 'z', label: 'First', value: 30 }, { key: 'a', label: 'Second', value: 70 },
    ] });
    expect(transaction).toHaveBeenCalledExactlyOnceWith('REPEATABLE READ', expect.any(Function));
    expect(query).toHaveBeenCalledTimes(2);
    for (const [sql, params] of query.mock.calls) {
      expect(sql).toContain('COUNT(*)');
      expect(sql).not.toMatch(/LIMIT|OFFSET|isEmbedded/);
      expect(params).toEqual([42]);
    }
  });

  it('keeps optional metrics out of starters while retaining existing starter defaults and fresh IDs', () => {
    registry.register({
      catalog: { ...registry.catalog(access)[0], metricKey: 'existing', defaultWidget: { ...widget, metricKey: 'existing' } },
      validate: async () => {}, evaluate: async () => ({ kind: 'scalar', value: 1 }),
    });
    const first = registry.starterWidgets(), second = registry.starterWidgets();
    expect(first.map(w => w.metricKey)).toEqual(['existing']);
    expect(second[0].id).not.toBe(first[0].id);
    first[0].metricConfig.segments = [];
    expect(second[0].metricConfig).toEqual(widget.metricConfig);
    expect(registry.catalog(access).map(c => c.metricKey)).toContain('test_case_filter_pie');
  });

  it('allows save/copy/backup with names and metadata preserved, without remapping filter text', async () => {
    widget.metricConfig = { segments: [segment({ filter: { tags: ['Smoke'], metadata: [{ key: 'tagIds', value: '2' }] } })] };
    await expect(registry.validateSave([widget], [], 1, access)).resolves.toBeUndefined();
    expect(await registry.copy([widget], 2, access)).toEqual([widget]);
    expect(await registry.copy([widget], 2, denied)).toEqual([]);
    await expect(registry.validateSave([widget], [widget], 1, denied)).resolves.toBeUndefined();
    const warnings: string[] = [];
    const restored = restoreDashboardBackup({ name: 'Shared', schemaVersion: 1, widgets: [widget] }, {
      folders: new Map(), tags: new Map([[2, 22]]), runs: new Map(),
    }, warnings);
    expect(restored.widgets[0].id).not.toBe(widget.id);
    expect(restored.widgets[0].metricConfig).toEqual(widget.metricConfig);
    await expect(registry.validateSave(restored.widgets, [], 2, access)).resolves.toBeUndefined();
  });
});
