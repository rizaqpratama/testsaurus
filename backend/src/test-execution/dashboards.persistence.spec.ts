import type { SaveDashboard } from '@testsaurus/shared';
import { randomUUID } from 'crypto';
import { DataSource, EntitySchema } from 'typeorm';
import { catalogReviewDependencies } from '../../test/fixtures/catalog-review.fixture';
import { AuditLog } from '../identity/domain/audit-log.entity';
import { IdentityAuditFacade } from '../identity/public/identity-audit.facade';
import { CreateDashboards1761400000000 } from '../platform/database/migrations/1761400000000-CreateDashboards';
import { User } from '../identity/domain/user.entity';
import { Scope } from '../identity/public/scopes';
import { Project } from '../test-management/domain/project.entity';
import { DashboardAccess, DashboardAccessPolicy } from './domain/dashboards/dashboard-access.policy';
import { Dashboard, DashboardPreference } from './domain/dashboards/dashboard.entity';
import { DashboardRecords } from './domain/dashboards/dashboard-records';
import { CreateDashboardUseCase } from './features/create-dashboard/create-dashboard.use-case';
import { DeleteDashboardUseCase } from './features/delete-dashboard/delete-dashboard.use-case';
import { GetDashboardUseCase } from './features/get-dashboard/get-dashboard.use-case';
import { ListDashboardsUseCase } from './features/list-dashboards/list-dashboards.use-case';
import { ResetDashboardUseCase } from './features/reset-dashboard/reset-dashboard.use-case';
import { SaveDashboardUseCase } from './features/save-dashboard/save-dashboard.use-case';
import { SelectDashboardUseCase } from './features/select-dashboard/select-dashboard.use-case';
import { ErrorRateMetric } from './domain/dashboards/metrics/error-rate.metric';
import { TestCaseFilterPieMetric } from './domain/dashboards/metrics/test-case-filter-pie.metric';
import { WidgetRegistry } from './domain/dashboards/widget.registry';
/**
 * The dashboard operations over one database, each built from its production use case.
 * Slices cannot import one another, so this cross-operation spec lives at the context root.
 */
function dashboardOperations(db: DataSource, registry: WidgetRegistry, policy: DashboardAccessPolicy) {
  const [catalog, scopes] = catalogReviewDependencies(db);
  const ledger = new IdentityAuditFacade({
    writeTransactional: (scope, entry) => scopes.within(scope, async () => {
      await db.getRepository(AuditLog).save(entry);
    }),
  } as any);
  const records = new DashboardRecords(db, policy, registry, catalog, scopes, ledger);
  const list = new ListDashboardsUseCase(db, records);
  const get = new GetDashboardUseCase(db, records);
  const create = new CreateDashboardUseCase(db, registry, records);
  const save = new SaveDashboardUseCase(registry, records);
  const reset = new ResetDashboardUseCase(registry, records);
  const remove = new DeleteDashboardUseCase(db, records);
  const select = new SelectDashboardUseCase(db, records);
  return {
    list: (projectId: number, access: DashboardAccess) => list.execute({ projectId, access }),
    get: (projectId: number, id: number, access: DashboardAccess) => get.execute({ projectId, id, access }),
    create: (projectId: number, access: DashboardAccess, name: unknown, sourceDashboardId?: number) =>
      create.execute({ projectId, access, name, sourceDashboardId }),
    save: (projectId: number, id: number, access: DashboardAccess, input: SaveDashboard, resetToDefault = false) =>
      resetToDefault
        ? reset.execute({ projectId, id, access, expectedRevision: input.expectedRevision })
        : save.execute({ projectId, id, access, changes: input }),
    remove: (projectId: number, id: number, access: DashboardAccess, expectedRevision: number) =>
      remove.execute({ projectId, id, access, expectedRevision }),
    select: (projectId: number, id: number, access: DashboardAccess) => select.execute({ projectId, id, access }),
  };
}

/** Opt-in isolated Postgres only. Never use an application DB.
 * Schemas mirror storage columns because Vitest does not emit tsc decorator metadata.
 * Production entity metadata is checked separately using the compiled backend. */
describe.skipIf(!process.env.DASHBOARD_TEST_POSTGRES)(
  'Dashboard PostgreSQL persistence',
  () => {
    let db: DataSource;
    let service: ReturnType<typeof dashboardOperations>;
    const policy = new DashboardAccessPolicy({} as any);
    const owner = { userId: 1, scopes: new Set<string>(), allScopes: false };
    const other = { userId: 2, scopes: new Set<string>(), allScopes: false };
    const admin = {
      ...owner,
      scopes: new Set([Scope.MANAGE_PROJECT_DASHBOARDS]),
    };
    const migration = new CreateDashboards1761400000000();
    const createService = (registry: WidgetRegistry) => dashboardOperations(db, registry, policy);
    beforeAll(async () => {
      db = new DataSource({
        type: 'postgres',
        host: '127.0.0.1',
        port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35439),
        username: 'postgres',
        password: 'dashboard_test',
        database: 'dashboard_test',
        entities: [
          new EntitySchema({
            name: 'Dashboard',
            target: Dashboard,
            tableName: 'dashboards',
            columns: {
              id: { type: Number, primary: true, generated: true },
              projectId: { type: Number },
              ownerUserId: { type: Number, nullable: true },
              kind: { type: String },
              name: { type: String },
              normalizedName: { type: String },
              schemaVersion: { type: Number, default: 1 },
              revision: { type: Number, default: 1 },
              widgets: { type: 'jsonb', default: [] },
              createdAt: { type: Date, createDate: true },
              updatedAt: { type: Date, updateDate: true },
            },
          }),
          new EntitySchema({
            name: 'DashboardPreference',
            target: DashboardPreference,
            tableName: 'dashboard_preferences',
            columns: {
              projectId: { type: Number, primary: true },
              userId: { type: Number, primary: true },
              dashboardId: { type: Number, nullable: true },
            },
          }),
          new EntitySchema({
            name: 'AuditLog',
            target: AuditLog,
            tableName: 'audit_logs',
            columns: {
              id: { type: Number, primary: true, generated: true },
              entityType: { type: String },
              entityId: { type: Number },
              projectId: { type: Number },
              action: { type: String },
              actorId: { type: Number, nullable: true },
              actorSub: { type: String, nullable: true },
              diff: { type: 'jsonb' },
              createdAt: { type: Date, createDate: true },
            },
          }),
          new EntitySchema({
            name: 'Project',
            target: Project,
            tableName: 'projects',
            columns: { id: { type: Number, primary: true } },
          }),
          new EntitySchema({
            name: 'User',
            target: User,
            tableName: 'users',
            columns: { id: { type: Number, primary: true } },
          }),
        ],
        synchronize: false,
      });
      await db.initialize();
      await db.query(
        'DROP TABLE IF EXISTS dashboard_preferences, dashboards, audit_logs, projects, users CASCADE',
      );
      await db.query('CREATE TABLE projects (id integer PRIMARY KEY)');
      await db.query('CREATE TABLE users (id integer PRIMARY KEY)');
      await db.query(
        'CREATE TABLE audit_logs (id SERIAL PRIMARY KEY, "entityType" varchar, "entityId" integer, "projectId" integer, action varchar, "actorId" integer, "actorSub" varchar, diff jsonb, "createdAt" timestamp DEFAULT now())',
      );
      await migration.up(db.createQueryRunner());
      await db.query('INSERT INTO projects VALUES (1),(2)');
      await db.query('INSERT INTO users VALUES (1),(2)');
      service = createService(new WidgetRegistry(policy));
    });
    afterAll(async () => {
      if (db?.isInitialized) await db.destroy();
    });
    it('serializes concurrent default creation and prevents shared deletion', async () => {
      const lists = await Promise.all([
        service.list(1, owner),
        service.list(1, other),
      ]);
      expect(lists[0].selectedDashboardId).toBe(lists[1].selectedDashboardId);
      expect(
        await db
          .getRepository(Dashboard)
          .count({ where: { projectId: 1, kind: 'project_default' } }),
      ).toBe(1);
      await expect(
        service.remove(1, lists[0].selectedDashboardId, admin, 1),
      ).rejects.toThrow('cannot be deleted');
    });
    it('enforces private ownership, route project, name uniqueness, selection and delete fallback', async () => {
      const personal = await service.create(1, owner, ' Mine ');
      expect(personal.name).toBe('Mine');
      await expect(service.get(1, personal.id, other)).rejects.toThrow(
        'not found',
      );
      await expect(service.get(2, personal.id, owner)).rejects.toThrow(
        'not found',
      );
      await expect(service.create(1, owner, 'mINE')).rejects.toThrow(
        'already exists',
      );
      await expect(service.select(1, personal.id, other)).rejects.toThrow(
        'not found',
      );
      await service.select(1, personal.id, owner);
      expect((await service.list(1, owner)).selectedDashboardId).toBe(
        personal.id,
      );
      await service.remove(1, personal.id, owner, personal.revision);
      expect((await service.list(1, owner)).selectedDashboardId).not.toBe(
        personal.id,
      );
    });
    it('allows only management scope on shared writes and rejects concurrent stale saves atomically', async () => {
      const def = (await service.list(1, owner)).dashboards[0];
      await expect(
        service.save(1, def.id, owner, {
          expectedRevision: def.revision,
          name: 'No',
          widgets: [],
        }),
      ).rejects.toThrow('Cannot edit');
      const results = await Promise.allSettled([
        service.save(1, def.id, admin, {
          expectedRevision: def.revision,
          name: 'A',
          widgets: [],
        }),
        service.save(1, def.id, admin, {
          expectedRevision: def.revision,
          name: 'B',
          widgets: [],
        }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect((await service.get(1, def.id, owner)).revision).toBe(
        def.revision + 1,
      );
      expect((await db.query('SELECT * FROM audit_logs')).length).toBe(1);
    });
    it('atomically saves widgets, copies fresh identities, and leaves private copies independent', async () => {
      const registry = new WidgetRegistry(policy);
      const widget = {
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
      } as any;
      registry.register({
        catalog: {
          metricKey: 'fixture',
          metricVersion: 1,
          label: 'Fixture',
          requiredScopes: [],
          views: ['number'],
          defaultWidget: widget,
        },
        validate: async () => {},
        evaluate: async () => ({ kind: 'scalar', value: 1 }),
      });
      const fixtureService = createService(registry);
      const def = (await fixtureService.list(1, admin)).dashboards[0];
      const saved = await fixtureService.save(1, def.id, admin, {
        expectedRevision: def.revision,
        name: def.name,
        widgets: [widget],
      });
      const copy = await fixtureService.create(1, owner, 'Widget copy', def.id);
      expect(copy.widgets[0].id).not.toBe(widget.id);
      expect(copy.widgets[0].metricConfig).toEqual(widget.metricConfig);
      await expect(
        fixtureService.save(1, def.id, admin, {
          expectedRevision: saved.revision,
          name: 'Invalid mutation',
          widgets: [widget, widget],
        }),
      ).rejects.toThrow('unique UUID');
      expect((await fixtureService.get(1, def.id, admin)).name).toBe(
        saved.name,
      );
      await fixtureService.save(1, def.id, admin, {
        expectedRevision: saved.revision,
        name: saved.name,
        widgets: [],
      });
      expect(
        (await fixtureService.get(1, copy.id, owner)).widgets,
      ).toHaveLength(1);
      await fixtureService.remove(1, copy.id, owner, copy.revision);
    });
    it('copies independently, resets with revisions, and enforces concurrent quantity limits', async () => {
      const def = (await service.list(1, owner)).dashboards[0];
      const copy = await service.create(1, owner, 'Copy', def.id);
      await service.save(1, def.id, admin, {
        expectedRevision: def.revision,
        name: 'Changed default',
        widgets: [],
      });
      expect((await service.get(1, copy.id, owner)).name).toBe('Copy');
      const reset = await service.save(
        1,
        copy.id,
        owner,
        { expectedRevision: copy.revision, name: '', widgets: [] },
        true,
      );
      await expect(
        service.save(
          1,
          copy.id,
          owner,
          { expectedRevision: copy.revision, name: '', widgets: [] },
          true,
        ),
      ).rejects.toThrow('changed');
      expect(reset.name).toBe('Copy');
      await Promise.all(
        Array.from({ length: 18 }, (_, i) =>
          service.create(1, owner, `Personal ${i}`),
        ),
      );
      const results = await Promise.allSettled([
        service.create(1, owner, 'Last A'),
        service.create(1, owner, 'Last B'),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(
        await db
          .getRepository(Dashboard)
          .count({ where: { projectId: 1, ownerUserId: 1, kind: 'personal' } }),
      ).toBe(20);
    });
    it('adds released starters only for new defaults or an authorized explicit restore', async () => {
      const registry = new WidgetRegistry(policy);
      const reader = { history: vi.fn() };
      new ErrorRateMetric(registry, reader as any).onModuleInit();
      new TestCaseFilterPieMetric(registry, db, ...catalogReviewDependencies(db)).onModuleInit();
      const metricsService = createService(registry);
      const existing = (await metricsService.list(1, owner)).dashboards[0];
      expect(existing.widgets).toEqual([]);
      await expect(
        metricsService.save(
          1,
          existing.id,
          admin,
          { expectedRevision: existing.revision, name: '', widgets: [] },
          true,
        ),
      ).rejects.toThrow('restricted');
      const allowed = {
        ...admin,
        scopes: new Set([
          Scope.MANAGE_PROJECT_DASHBOARDS,
          Scope.READ_TEST_RUNS,
        ]),
      };
      const restored = await metricsService.save(
        1,
        existing.id,
        allowed,
        { expectedRevision: existing.revision, name: '', widgets: [] },
        true,
      );
      expect(restored.widgets[0].metricKey).toBe('automation_error_rate');
      expect(restored.widgets).toHaveLength(1);
      const fresh = (await metricsService.list(2, other)).dashboards[0];
      expect(fresh.widgets[0].metricKey).toBe('automation_error_rate');
      expect(fresh.widgets).toHaveLength(1);
      const copy = await metricsService.create(
        2,
        other,
        'Restricted copy',
        fresh.id,
      );
      expect(copy.widgets).toEqual([]);
      expect(copy.omittedWidgetCount).toBe(1);
      expect(reader.history).not.toHaveBeenCalled();
    });
    it('saves and copies Pie Chart configuration; personal resets follow the default and shared resets exclude pie', async () => {
      const registry = new WidgetRegistry(policy);
      new TestCaseFilterPieMetric(registry, db, ...catalogReviewDependencies(db)).onModuleInit();
      const pieService = createService(registry);
      const allowed = { ...admin, userId: 2, scopes: new Set([Scope.MANAGE_PROJECT_DASHBOARDS, Scope.READ_TEST_CASES]) };
      const def = (await pieService.list(1, allowed)).dashboards[0];
      const widget = { ...registry.catalog(allowed)[0].defaultWidget, id: randomUUID() };
      const saved = await pieService.save(1, def.id, allowed, {
        expectedRevision: def.revision, name: def.name, widgets: [widget],
      });
      const copy = await pieService.create(1, allowed, 'Pie copy', def.id);
      expect(copy.widgets[0].id).not.toBe(widget.id);
      expect(copy.widgets[0].metricConfig).toEqual(widget.metricConfig);
      const resetCopy = await pieService.save(1, copy.id, allowed, {
        expectedRevision: copy.revision, name: '', widgets: [],
      }, true);
      expect(resetCopy.widgets[0].metricKey).toBe('test_case_filter_pie');
      expect(resetCopy.widgets[0].id).not.toBe(copy.widgets[0].id);
      const restored = await pieService.save(1, def.id, allowed, {
        expectedRevision: saved.revision, name: '', widgets: [],
      }, true);
      expect(restored.widgets).toEqual([]);
      expect((await pieService.get(1, copy.id, allowed)).widgets).toHaveLength(1);
    });
    it('cascades deletion and supports reversible migration', async () => {
      const d = await service.create(2, other, 'Cascade');
      await service.select(2, d.id, other);
      await db.query('DELETE FROM users WHERE id=2');
      expect(
        await db.getRepository(Dashboard).count({ where: { ownerUserId: 2 } }),
      ).toBe(0);
      expect(
        await db
          .getRepository(DashboardPreference)
          .count({ where: { userId: 2 } }),
      ).toBe(0);
      await db.query('DELETE FROM projects WHERE id=1');
      expect(
        await db.getRepository(Dashboard).count({ where: { projectId: 1 } }),
      ).toBe(0);
      await migration.down(db.createQueryRunner());
      await migration.up(db.createQueryRunner());
      expect(await db.getRepository(Dashboard).count()).toBe(0);
    });
  },
);
