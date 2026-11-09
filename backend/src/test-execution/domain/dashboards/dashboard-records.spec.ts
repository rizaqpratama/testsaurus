import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccessPolicy } from './dashboard-access.policy';
import { DashboardRecords } from './dashboard-records';

const owner = { userId: 1, scopes: new Set<string>(), allScopes: false };
const admin = { userId: 2, scopes: new Set<string>([Scope.MANAGE_PROJECT_DASHBOARDS]), allScopes: false };

function fixture(row: Record<string, unknown> | null, options: { locked?: boolean } = {}) {
  const calls: string[] = [];
  const em = {
    findOne: vi.fn(async () => { calls.push('find'); return row; }),
    save: vi.fn(async (value: unknown) => { calls.push('save'); return value; }),
  };
  const db = { transaction: vi.fn(async (work: (em: unknown) => unknown) => { calls.push('begin'); return work(em); }) };
  const catalog = { lockProject: vi.fn(async () => { calls.push('lock'); return options.locked === false ? null : { id: 1 }; }) };
  const ledger = { writeTransactional: vi.fn(async () => { calls.push('audit'); }) };
  const registry = { starterWidgets: () => [] };
  const records = new DashboardRecords(db as never, new DashboardAccessPolicy({} as never), registry as never, catalog as never, { current: () => ({}) } as never, ledger as never);
  return { calls, em, ledger, records, catalog };
}
const personal = () => ({ id: 5, projectId: 1, kind: 'personal', ownerUserId: 1, name: 'Mine', normalizedName: 'mine', widgets: [], revision: 3, schemaVersion: 1 });
const shared = () => ({ id: 6, projectId: 1, kind: 'project_default', ownerUserId: null, name: 'Project Default', normalizedName: 'project default', widgets: [], revision: 3, schemaVersion: 1 });

describe('DashboardRecords validation rules', () => {
  const { records } = fixture(null);

  it('trims names and bounds them to 1-80 characters', () => {
    expect(records.name('  Team view ')).toBe('Team view');
    for (const input of ['', '   ', 'x'.repeat(81), undefined, 4]) expect(() => records.name(input)).toThrow(BadRequestException);
    expect(records.name('x'.repeat(80))).toHaveLength(80);
  });

  it('requires a positive integer revision and reports a stale one as a conflict', () => {
    const dashboard = personal() as never;
    expect(() => records.revision(dashboard, 3)).not.toThrow();
    expect(() => records.revision(dashboard, 2)).toThrow(ConflictException);
    for (const revision of [0, -1, 1.5, Number.NaN]) expect(() => records.revision(dashboard, revision)).toThrow(BadRequestException);
  });

  it('copies widgets with fresh identities and no shared references', () => {
    const widgets = [{ id: 'old', metricConfig: { nested: [1] } }] as never[];
    const [copy] = records.clone(widgets) as Array<{ id: string; metricConfig: { nested: number[] } }>;
    expect(copy.id).not.toBe('old');
    expect(copy.metricConfig).toEqual({ nested: [1] });
    expect(copy.metricConfig).not.toBe((widgets[0] as { metricConfig: unknown }).metricConfig);
  });

  it('shows personal dashboards only to their owner and the shared default to everyone', () => {
    const policy = new DashboardAccessPolicy({} as never);
    expect(policy.canRead(personal() as never, owner)).toBe(true);
    expect(policy.canRead(personal() as never, admin)).toBe(false);
    expect(policy.canRead(shared() as never, admin)).toBe(true);
  });
});

describe('DashboardRecords.edit', () => {
  it('runs lock, visibility, permission and revision checks before the change, then saves and audits the shared default once', async () => {
    const { calls, records, ledger } = fixture(shared());
    const result = await records.edit(1, 6, admin, 3, async (d) => { calls.push('change'); d.name = 'Renamed'; return 2; });
    expect(calls).toEqual(['begin', 'lock', 'find', 'change', 'save', 'audit']);
    expect(result).toMatchObject({ id: 6, name: 'Renamed', revision: 4, omittedWidgetCount: 2 });
    expect(ledger.writeTransactional).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      entityType: 'ProjectDashboard', entityId: 6, projectId: 1, action: 'updated', actorId: 2,
      diff: { dashboard: { old: { name: 'Project Default', widgets: [], revision: 3 }, new: { name: 'Renamed', widgets: [], revision: 4 } } },
    }));
  });

  it('does not audit a personal dashboard, and checks name uniqueness before saving', async () => {
    const { calls, records } = fixture(personal());
    await records.edit(1, 5, owner, 3, async () => 0);
    expect(calls).toEqual(['begin', 'lock', 'find', 'find', 'save']);
  });

  it.each([
    ['a missing project', null, owner, NotFoundException, { locked: false }],
    ['a dashboard it cannot read', personal(), admin, NotFoundException, {}],
    ['a shared default without management scope', shared(), owner, ForbiddenException, {}],
  ])('rejects %s before the change runs', async (_name, row, access, error, options) => {
    const { records } = fixture(row as never, options);
    const change = vi.fn();
    await expect(records.edit(1, 5, access, 3, change)).rejects.toThrow(error);
    expect(change).not.toHaveBeenCalled();
  });

  it('rejects an unsupported schema and a stale revision without changing or saving', async () => {
    const stale = fixture(personal());
    await expect(stale.records.edit(1, 5, owner, 2, vi.fn())).rejects.toThrow(ConflictException);
    expect(stale.em.save).not.toHaveBeenCalled();
    const future = fixture({ ...personal(), schemaVersion: 2 });
    await expect(future.records.edit(1, 5, owner, 3, vi.fn())).rejects.toThrow('Unsupported dashboard schema');
  });
});
