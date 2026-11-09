import { DataSource, EntitySchema } from 'typeorm';
import { catalogReviewDependencies } from './fixtures/catalog-review.fixture';
import { Project } from '../src/test-management/domain/project.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';
import { automationReaders, automationReporting, buildExclusions } from './fixtures/automation-reporting.fixture';
import { ProjectAutomationReportingSettings as Settings } from '../src/test-execution/domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun as Selection } from '../src/test-execution/domain/project-dashboard-automation-test-run.entity';

// Opt-in, disposable database only. Never uses the application database.
describe.skipIf(!process.env.MEASUREMENT_TEST_POSTGRES)('Measurement selection PostgreSQL writes', () => {
  let db: DataSource;
  let service: ReturnType<typeof automationReporting>;
  const audit = { log: vi.fn() };
  const actor = { id: 1, sub: 'reviewer' };
  const ids = async () => (await db.getRepository(Selection).find({ where: { projectId: 1 }, order: { testRunId: 'ASC' } })).map((row) => row.testRunId);

  beforeAll(async () => {
    db = new DataSource({
      type: 'postgres', host: '127.0.0.1', port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35440),
      username: 'postgres', password: 'measurement_test', database: 'measurement_test',
      synchronize: true,
      entities: [
        new EntitySchema({ name: 'Project', target: Project, tableName: 'projects', columns: { id: { type: Number, primary: true } } }),
        new EntitySchema({ name: 'TestRun', target: TestRun, tableName: 'test_runs', columns: {
          id: { type: Number, primary: true }, projectId: { type: Number }, name: { type: String, default: 'Run' },
          executionMode: { type: String, default: 'automated' }, branch: { type: String, nullable: true }, status: { type: String, default: 'completed' },
        } }),
        new EntitySchema<Selection>({ name: 'Selection', target: Selection, tableName: 'project_dashboard_automation_test_runs', columns: {
          projectId: { type: Number, primary: true }, testRunId: { type: Number, primary: true }, createdAt: { type: 'timestamp', createDate: true },
        }, relations: { testRun: { type: 'many-to-one', target: 'TestRun', joinColumn: { name: 'testRunId' } } } }),
        new EntitySchema({ name: 'Settings', target: Settings, tableName: 'project_automation_reporting_settings', columns: {
          projectId: { type: Number, primary: true }, updatedAt: { type: 'timestamp' },
        } }),
      ],
    });
    await db.initialize();
    service = automationReporting(db, db.getRepository(Selection), {} as any, {} as any, db.getRepository(Settings), db.getRepository(TestRun), {} as any, {} as any, audit as any, ...catalogReviewDependencies(db));
  });
  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });
  beforeEach(async () => {
    audit.log.mockReset();
    await db.query('TRUNCATE project_dashboard_automation_test_runs, project_automation_reporting_settings, test_runs, projects CASCADE');
    await db.getRepository(Project).save([{ id: 1 }, { id: 2 }]);
    await db.getRepository(TestRun).save(Array.from({ length: 55 }, (_, index) => ({ id: index + 1, projectId: 1 })));
    await db.getRepository(TestRun).save([{ id: 70, projectId: 2 }, { id: 71, projectId: 1, executionMode: 'manual' }]);
  });

  it('preserves concurrent additions and removals from the first write onward', async () => {
    await Promise.all([service.updateSelections(1, [1], [], actor), service.updateSelections(1, [2], [], actor)]);
    expect(await ids()).toEqual([1, 2]);
    await Promise.all([service.updateSelections(1, [], [1], actor), service.updateSelections(1, [3], [], actor)]);
    expect(await ids()).toEqual([2, 3]);
    expect(audit.log).toHaveBeenCalledTimes(4);
    expect(audit.log).toHaveBeenCalledWith('ProjectAutomationReporting', 1, 1, 'updated', actor, expect.objectContaining({ selectedTestRunIds: expect.any(Object) }));
  });

  it('applies overview deltas to the latest selection, preserving unrelated run-detail changes', async () => {
    await service.replaceSelections(1, [1, 2], actor);
    await service.updateSelections(1, [3], [], actor); // detail change after overview loaded
    await service.updateSelections(1, [4], [1], actor); // overview Save
    expect(await ids()).toEqual([2, 3, 4]);
    expect((await service.selections(1)).map((run) => run.id).sort()).toEqual([2, 3, 4]);
  });

  it('enforces the 50-run limit under concurrent additions and rolls back a rejected edit', async () => {
    await service.replaceSelections(1, Array.from({ length: 49 }, (_, i) => i + 1), actor);
    const results = await Promise.allSettled([service.updateSelections(1, [50], [], actor), service.updateSelections(1, [51], [], actor)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(await ids()).toHaveLength(50);
    await expect(service.updateSelections(1, [52, 53], [1], actor)).rejects.toThrow('At most 50');
    expect(await ids()).toContain(1);
  });

  it('rejects manual, missing and cross-project runs on both add and remove', async () => {
    for (const id of [70, 71, 999]) {
      await expect(service.updateSelections(1, [id], [], actor)).rejects.toThrow('automated test run in this project');
      await expect(service.updateSelections(1, [], [id], actor)).rejects.toThrow('automated test run in this project');
    }
    await expect(service.updateSelections(999, [1], [], actor)).rejects.toThrow('Project not found');
    expect(await ids()).toEqual([]);
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('marks selection changes as pending refresh without recalculating, and repeated writes are idempotent', async () => {
    const calculate = vi.spyOn(service, 'calculateProject');
    const old = new Date('2020-01-01T00:00:00Z');
    await db.getRepository(Settings).save({ projectId: 1, updatedAt: old });
    await service.updateSelections(1, [1], [], actor);
    const changed = (await db.getRepository(Settings).findOneByOrFail({ projectId: 1 })).updatedAt;
    expect(changed.getTime()).toBeGreaterThan(old.getTime());
    await service.updateSelections(1, [1], [], actor);
    expect((await db.getRepository(Settings).findOneByOrFail({ projectId: 1 })).updatedAt).toEqual(changed);
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(calculate).not.toHaveBeenCalled();
    calculate.mockRestore();
  });

  it('rejects ambiguous deltas and duplicate replacement entries', async () => {
    await expect(service.updateSelections(1, [1], [1], actor)).rejects.toThrow('both added and removed');
    await expect(service.replaceSelections(1, [1, 1], actor)).rejects.toThrow('duplicates');
  });
});
