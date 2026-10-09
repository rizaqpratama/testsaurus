import { WidgetRegistry } from './widget.registry';
import { DashboardAccessPolicy } from './dashboard-access.policy';
import { randomUUID } from 'crypto';
const widget = (extra = {}) =>
  ({
    id: randomUUID(),
    metricKey: 'fixture',
    metricVersion: 1,
    metricConfig: {},
    viewKey: 'number',
    viewVersion: 1,
    viewConfig: {},
    title: 'Fixture',
    hidden: false,
    layouts: {
      desktop: { x: 0, y: 0, w: 4, h: 2 },
      tablet: { x: 0, y: 0, w: 3, h: 2 },
      mobile: { x: 0, y: 0, w: 1, h: 2 },
    },
    ...extra,
  }) as any;
describe('WidgetRegistry', () => {
  const access = { userId: 1, scopes: new Set(['READ']), allScopes: false };
  let registry: WidgetRegistry;
  let evaluate: ReturnType<typeof vi.fn<() => Promise<any>>>;
  beforeEach(() => {
    registry = new WidgetRegistry(new DashboardAccessPolicy({} as any));
    evaluate = vi.fn().mockResolvedValue({ kind: 'scalar', value: 12 });
    registry.register({
      catalog: {
        metricKey: 'fixture',
        metricVersion: 1,
        label: 'Fixture',
        requiredScopes: ['READ'],
        views: ['number', 'table'],
        defaultWidget: widget(),
      },
      validate: vi.fn().mockResolvedValue(undefined),
      evaluate,
    });
  });
  it('filters catalog and never calls forbidden metric providers', async () => {
    const denied = { ...access, scopes: new Set<string>() };
    expect(registry.catalog(denied)).toEqual([]);
    const w = widget();
    const r = await registry.batch([w], 2, denied);
    expect(r[w.id].status).toBe('forbidden');
    expect(evaluate).not.toHaveBeenCalled();
  });
  it('deduplicates metric configs across views while isolating invalid neighbors', async () => {
    const first = widget({ metricConfig: { a: 1, b: 2 } }),
      second = widget({ viewKey: 'table', metricConfig: { b: 2, a: 1 } }),
      invalid = widget({ viewKey: 'pie' }),
      hidden = widget({ hidden: true });
    const result = await registry.batch(
      [first, second, invalid, hidden],
      2,
      access,
    );
    expect(result[first.id].status).toBe('ready');
    expect(result[second.id].status).toBe('ready');
    expect(result[invalid.id].status).toBe('error');
    expect(result[hidden.id]).toBeUndefined();
    expect(evaluate).toHaveBeenCalledTimes(1);
  });
  it('rejects duplicate IDs and oversized envelopes', async () => {
    const w = widget();
    await expect(registry.batch([w, w], 2, access)).rejects.toThrow(
      'unique UUID',
    );
    await expect(
      registry.batch(
        Array.from({ length: 31 }, () => widget()),
        2,
        access,
      ),
    ).rejects.toThrow('limit');
  });
  it('preserves restricted widgets unchanged but rejects reconfiguration', async () => {
    const w = widget();
    const denied = { ...access, scopes: new Set<string>() };
    await expect(
      registry.validateSave([w], [w], 2, denied),
    ).resolves.toBeUndefined();
    await expect(
      registry.validateSave([{ ...w, title: 'Changed' }], [w], 2, denied),
    ).rejects.toThrow('retained unchanged');
    await expect(
      registry.validateSave([], [w], 2, denied),
    ).resolves.toBeUndefined();
  });
  it('does not expose provider exception details', async () => {
    evaluate.mockRejectedValue(new Error('secret SQL credential'));
    const w = widget();
    const result = await registry.batch([w], 2, access);
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(result[w.id].status).toBe('error');
  });
  it('has no production catalog until a metric is registered', () => {
    expect(
      new WidgetRegistry(new DashboardAccessPolicy({} as any)).catalog(access),
    ).toEqual([]);
  });
});
