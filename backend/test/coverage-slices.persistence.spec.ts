import { DataSource, EntitySchema, type QueryRunner } from 'typeorm';
import { CreateTestCoverageSnapshots1761500000000 } from '../src/platform/database/migrations/1761500000000-CreateTestCoverageSnapshots';
import { VersionCoverageSnapshots1793200000000 } from '../src/platform/database/migrations/1793200000000-VersionCoverageSnapshots';
import { summarizeCoverage } from '../src/test-management/domain/coverage-summary';
import { ProjectTestCoverageSnapshot as Snapshot } from '../src/test-management/domain/project-test-coverage-snapshot.entity';
import { Project } from '../src/test-management/domain/project.entity';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { coverageHistoryFixture, coverageSliceFixture } from './fixtures/coverage-slices.fixture';

/** Disposable PostgreSQL fixture only; run separately from other dashboard persistence suites. */
describe.skipIf(!process.env.DASHBOARD_TEST_POSTGRES)(
  'Daily Test Coverage PostgreSQL snapshots',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    let service: ReturnType<typeof coverageSliceFixture>;
    let reader: ReturnType<typeof coverageHistoryFixture>;
    const migration = new CreateTestCoverageSnapshots1761500000000();
    const versioning = new VersionCoverageSnapshots1793200000000();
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
            name: 'Project',
            target: Project,
            tableName: 'projects',
            columns: { id: { type: Number, primary: true } },
          }),
          new EntitySchema({
            name: 'TestCase',
            target: TestCase,
            tableName: 'test_cases',
            columns: {
              id: { type: Number, primary: true },
              projectId: { type: Number },
              status: { type: String },
              priority: { type: String },
              content: { type: String },
              automationTestCoverage: { type: String, nullable: true },
              isEmbedded: { type: Boolean },
            },
          }),
          new EntitySchema({
            name: 'Snapshot',
            target: Snapshot,
            tableName: 'project_test_coverage_snapshots',
            columns: {
              id: { type: Number, primary: true, generated: true },
              projectId: { type: Number },
              captureDate: { type: 'date' },
              calculatedAt: { type: 'timestamptz' },
              definitionVersion: { type: Number },
              source: { type: String },
              eligibleCount: { type: Number },
              autoCount: { type: Number },
              categoryCounts: { type: 'jsonb' },
              coveragePercent: {
                type: 'numeric',
                precision: 7,
                scale: 4,
                nullable: true,
              },
              availability: { type: String },
              complete: { type: Boolean },
            },
          }),
        ],
      });
      await db.initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      await db.query(
        'DROP TABLE IF EXISTS project_test_coverage_snapshots, test_cases, projects CASCADE',
      );
      await db.query('CREATE TABLE projects (id integer PRIMARY KEY)');
      await db.query(
        `CREATE TABLE test_cases (id integer PRIMARY KEY, "projectId" integer, status varchar, "automationTestCoverage" varchar, "isEmbedded" boolean, priority varchar DEFAULT 'medium', content text DEFAULT '')`,
      );
      await migration.up(runner);
      await versioning.up(runner);
      await db.query('INSERT INTO projects VALUES (1),(2),(3),(4),(5)');
      await db.query(`INSERT INTO test_cases (id,"projectId",status,"automationTestCoverage","isEmbedded") VALUES
      (1,1,'active','auto',false),(2,1,'active','auto',false),
      (3,1,'active','manual',false),(4,1,'active','modified',false),
      (5,1,'active','stale',false),(6,1,'active','skipped',false),
      (7,1,'active','other',false),(8,1,'active','legacy',false),
      (9,1,'draft','auto',false),(10,1,'deprecated','auto',false),
      (11,1,'active','auto',true)`);
      // Issue #185's exact nine-case reproduction, plus boundary exclusions.
      await db.query(`INSERT INTO test_cases (id,"projectId",status,"automationTestCoverage","isEmbedded",priority) VALUES
        (30,3,'active','auto',false,'high'),(31,3,'active','modified',false,'medium'),
        (32,3,'active','stale',false,'high'),(33,3,'active','manual',false,'medium'),
        (34,3,'active','auto',false,'low'),(35,3,'active','auto',false,'critical'),
        (36,3,'active','skipped',false,'high'),(37,3,'active','other',false,'medium'),
        (38,3,'active',NULL,false,'medium'),
        (20,2,'active','auto',false,'low'),(21,2,'active','auto',false,'critical'),
        (22,2,'active','skipped',false,'high')`);
      for (const [i, priority] of ['high', 'medium'].entries()) {
        for (const [j, category] of ['auto', 'modified', 'stale', 'manual'].entries()) {
          await db.query(`INSERT INTO test_cases (id,"projectId",status,"automationTestCoverage","isEmbedded",priority)
            VALUES ($1,4,'active',$2,false,$3)`, [40 + i * 4 + j, category, priority]);
        }
      }
      await db.query(`UPDATE test_cases SET content = 'Scenario Outline: one source\nExamples:\n| n |\n| 1 |\n| 2 |' WHERE id = 1`);
      service = coverageSliceFixture(db, db.getRepository(Project));
      reader = coverageHistoryFixture(db.getRepository(Snapshot));
    });
    afterAll(async () => {
      if (runner) await runner.release();
      if (db?.isInitialized) await db.destroy();
    });

    it('filters both predicates before aggregation and counts outlines once', async () => {
      expect(await service.captureAll(new Date('2026-10-08T01:00:00Z')))
        .toMatchObject({ created: 5, existing: 0 });
      const one = await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 });
      expect(one).toMatchObject({
        definitionVersion: 2, eligibleCount: 5, autoCount: 2, coveragePercent: '40.0000',
        categoryCounts: { auto: 2, manual: 1, modified: 1, stale: 1, skipped: 0, other: 0, unknown: 0 },
      });
      expect(await db.getRepository(Snapshot).findOneByOrFail({ projectId: 3 }))
        .toMatchObject({ eligibleCount: 4, autoCount: 1, coveragePercent: '25.0000' });
      expect(await db.getRepository(Snapshot).findOneByOrFail({ projectId: 4 }))
        .toMatchObject({ eligibleCount: 8, autoCount: 2, categoryCounts: { auto: 2, modified: 2, stale: 2, manual: 2 } });
      for (const projectId of [2, 5]) {
        expect(await db.getRepository(Snapshot).findOneByOrFail({ projectId }))
          .toMatchObject({ eligibleCount: 0, autoCount: 0, coveragePercent: null, availability: 'no_eligible_cases' });
      }
    });

    it('retains v1 history while creating exactly one same-day v2 capture', async () => {
      const repo = db.getRepository(Snapshot);
      const legacy = await repo.save({
        projectId: 1, captureDate: '2026-10-09', calculatedAt: new Date('2026-10-09T01:00:00Z'),
        definitionVersion: 1, source: 'test_cases', ...summarizeCoverage([{ category: 'auto', count: 8 }]),
      });
      const outcomes = await Promise.all([
        service.captureProject(1, new Date('2026-10-09T02:00:00Z')),
        service.captureProject(1, new Date('2026-10-09T02:00:00Z')),
      ]);
      expect(outcomes.sort()).toEqual(['created', 'existing']);
      await db.query(`UPDATE test_cases SET "automationTestCoverage" = 'auto' WHERE id = 3`);
      expect(await service.captureProject(1, new Date('2026-10-09T18:00:00Z'))).toBe('existing');
      expect(await repo.findOneByOrFail({ projectId: 1, captureDate: '2026-10-09', definitionVersion: 2 }))
        .toMatchObject({ autoCount: 2, eligibleCount: 5 });
      expect(await repo.findOneByOrFail({ id: legacy.id })).toEqual(legacy);
      expect(await service.captureProject(1, new Date('2026-10-10T01:00:00Z'))).toBe('created');
      expect(await repo.findOneByOrFail({ projectId: 1, captureDate: '2026-10-10' }))
        .toMatchObject({ autoCount: 3 });
    });

    it('filters points, latest, metadata and gaps by version with no legacy fallback', async () => {
      await db.getRepository(Snapshot).insert({
        projectId: 1, captureDate: '2026-10-07', calculatedAt: new Date('2026-10-07T01:00:00Z'),
        definitionVersion: 1, source: 'test_cases', ...summarizeCoverage([{ category: 'auto', count: 8 }]),
      });
      const period = { from: '2026-10-07T00:00:00Z', to: '2026-10-11T00:00:00Z' };
      const current = await reader.history(1, period);
      expect(current.points.map(p => [p.definitionVersion, p.autoCount])).toEqual([[2, 2], [2, 2], [2, 3]]);
      expect(current.latest?.captureDate).toBe('2026-10-10');
      expect(current.metadata).toMatchObject({
        oldestCapturedAt: '2026-10-08T01:00:00.000Z', newestCapturedAt: '2026-10-10T01:00:00.000Z',
        missingDays: ['2026-10-07'], partialHistory: true,
      });
      const old = await reader.history(1, period, 1);
      expect(old.points.map(p => p.definitionVersion)).toEqual([1, 1]);
      expect(old.latest?.captureDate).toBe('2026-10-09');
      expect(old.metadata.missingDays).toEqual(['2026-10-08', '2026-10-10']);
      const legacyOnly = await reader.history(1, { from: period.from, to: '2026-10-08T00:00:00Z' });
      expect(legacyOnly.points).toEqual([]);
      expect(legacyOnly.latest).toBeNull();
      expect((await reader.history(2, period)).latest?.coveragePercent).toBeNull();
    });

    it('refuses a destructive rollback before changing indexes or data', async () => {
      const count = await db.getRepository(Snapshot).count();
      await expect(versioning.down(runner)).rejects.toThrow('multiple definitions');
      expect(await db.getRepository(Snapshot).count()).toBe(count);
      const indexes = await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'project_test_coverage_snapshots'`);
      expect(indexes.map((r: { indexname: string }) => r.indexname)).toContain('coverage_snapshot_project_day_version');
      expect(indexes.map((r: { indexname: string }) => r.indexname)).not.toContain('coverage_snapshot_project_day');
    });

    it('upgrades retained v1 data, sets only new defaults, and reverses an unambiguous migration', async () => {
      await db.query('TRUNCATE project_test_coverage_snapshots');
      await versioning.down(runner);
      // Insert using the original database default, then migrate the existing database.
      await db.query(`INSERT INTO project_test_coverage_snapshots
        ("projectId","captureDate","calculatedAt","eligibleCount","autoCount","categoryCounts","coveragePercent",availability)
        VALUES (1,'2026-10-01','2026-10-01T01:00:00Z',1,1,'{"auto":1}',100,'ready')`);
      await versioning.up(runner);
      expect(await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 })).toMatchObject({ definitionVersion: 1 });
      await db.query(`INSERT INTO project_test_coverage_snapshots
        ("projectId","captureDate","calculatedAt","eligibleCount","autoCount","categoryCounts","coveragePercent",availability)
        VALUES (1,'2026-10-02','2026-10-02T01:00:00Z',1,1,'{"auto":1}',100,'ready')`);
      expect(await db.getRepository(Snapshot).findOneByOrFail({ captureDate: '2026-10-02' })).toMatchObject({ definitionVersion: 2 });
      await versioning.down(runner);
      await migration.down(runner);
      expect((await db.query("SELECT to_regclass('project_test_coverage_snapshots') AS name"))[0].name).toBeNull();
    });

    it('adopts an existing versioned index, updates the default, and tolerates retries without changing saved data', async () => {
      await db.query('DROP TABLE IF EXISTS project_test_coverage_snapshots');
      await migration.up(runner);
      await db.query(`INSERT INTO project_test_coverage_snapshots
        ("projectId","captureDate","calculatedAt","eligibleCount","autoCount","categoryCounts","coveragePercent",availability)
        VALUES (1,'2026-10-01','2026-10-01T01:00:00Z',1,1,'{"auto":1}',100,'ready')`);
      // An earlier migration already changed uniqueness, but kept the v1 default.
      await db.query(`CREATE UNIQUE INDEX coverage_snapshot_project_day_version ON project_test_coverage_snapshots
        ("projectId", "captureDate", "definitionVersion")`);
      const saved = await db.getRepository(Snapshot).find();
      // Both indexes may exist if a prior upgrade stopped before removing the old one.
      await versioning.up(runner);
      // The logged startup failure has only the versioned index; retries must work too.
      await versioning.up(runner);
      expect(await db.getRepository(Snapshot).find()).toEqual(saved);
      const indexes = await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'project_test_coverage_snapshots'`);
      expect(indexes.map((r: { indexname: string }) => r.indexname)).toContain('coverage_snapshot_project_day_version');
      expect(indexes.map((r: { indexname: string }) => r.indexname)).not.toContain('coverage_snapshot_project_day');
      expect((await db.query(`SELECT column_default FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'project_test_coverage_snapshots'
        AND column_name = 'definitionVersion'`))[0].column_default).toBe('2');
      await migration.down(runner);
    });

    it.each([
      'CREATE INDEX coverage_snapshot_project_day_version ON project_test_coverage_snapshots ("projectId")',
      'CREATE UNIQUE INDEX coverage_snapshot_project_day_version ON project_test_coverage_snapshots ("projectId", "captureDate", "definitionVersion") WHERE "definitionVersion" = 2',
    ])('refuses an incompatible index before dropping legacy uniqueness or changing defaults: %s', async (sql) => {
      await db.query('DROP TABLE IF EXISTS project_test_coverage_snapshots');
      await migration.up(runner);
      await db.query(sql);
      await expect(versioning.up(runner)).rejects.toThrow('incompatible definition');
      expect((await db.query("SELECT to_regclass('coverage_snapshot_project_day') AS name"))[0].name)
        .toBe('coverage_snapshot_project_day');
      expect((await db.query(`SELECT column_default FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'project_test_coverage_snapshots'
        AND column_name = 'definitionVersion'`))[0].column_default).toBe('1');
      await migration.down(runner);
    });
  },
);
