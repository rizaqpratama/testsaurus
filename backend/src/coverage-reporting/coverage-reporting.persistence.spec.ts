import { DataSource, EntitySchema } from 'typeorm';
import { Project } from '../projects/project.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { ProjectTestCoverageSnapshot as Snapshot } from './project-test-coverage-snapshot.entity';
import { CreateTestCoverageSnapshots1761500000000 } from '../database/migrations/1761500000000-CreateTestCoverageSnapshots';
import { CoverageReportingService } from './coverage-reporting.service';
import { CoverageReportingReader } from './coverage-reporting.reader';

/** Disposable PostgreSQL fixture only; run separately from other dashboard persistence suites. */
describe.skipIf(!process.env.DASHBOARD_TEST_POSTGRES)(
  'Daily Test Coverage PostgreSQL snapshots',
  () => {
    let db: DataSource;
    let service: CoverageReportingService;
    let reader: CoverageReportingReader;
    const migration = new CreateTestCoverageSnapshots1761500000000();
    beforeAll(async () => {
      db = new DataSource({
        type: 'postgres',
        host: '127.0.0.1',
        port: 35439,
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
              automationTestCoverage: { type: String },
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
      await db.query(
        'DROP TABLE IF EXISTS project_test_coverage_snapshots, test_cases, projects CASCADE',
      );
      await db.query('CREATE TABLE projects (id integer PRIMARY KEY)');
      await db.query(
        'CREATE TABLE test_cases (id integer PRIMARY KEY, "projectId" integer, status varchar, "automationTestCoverage" varchar, "isEmbedded" boolean)',
      );
      await migration.up(db.createQueryRunner());
      await db.query('INSERT INTO projects VALUES (1),(2)');
      await db.query(`INSERT INTO test_cases VALUES
      (1,1,'active','auto',false),(2,1,'active','auto',false),
      (3,1,'active','manual',false),(4,1,'active','modified',false),
      (5,1,'active','stale',false),(6,1,'active','skipped',false),
      (7,1,'active','other',false),(8,1,'active','legacy',false),
      (9,1,'draft','auto',false),(10,1,'deprecated','auto',false),
      (11,1,'active','auto',true)`);
      service = new CoverageReportingService(db, db.getRepository(Project));
      reader = new CoverageReportingReader(db.getRepository(Snapshot));
    });
    afterAll(async () => {
      if (db?.isInitialized) await db.destroy();
    });

    it('captures one source record per case, excludes draft/deprecated/embedded, and saves empty projects', async () => {
      const result = await service.captureAll(new Date('2026-10-08T01:00:00Z'));
      expect(result).toMatchObject({ created: 2, existing: 0 });
      const one = await db
        .getRepository(Snapshot)
        .findOneByOrFail({ projectId: 1 });
      const two = await db
        .getRepository(Snapshot)
        .findOneByOrFail({ projectId: 2 });
      expect(one).toMatchObject({
        eligibleCount: 8,
        autoCount: 2,
        coveragePercent: '25.0000',
        categoryCounts: {
          auto: 2,
          manual: 1,
          modified: 1,
          stale: 1,
          skipped: 1,
          other: 1,
          unknown: 1,
        },
      });
      expect(two).toMatchObject({
        eligibleCount: 0,
        autoCount: 0,
        coveragePercent: null,
        availability: 'no_eligible_cases',
      });
    });
    it('keeps the first successful day immutable across retries and simultaneous invocations', async () => {
      await db.query(
        `UPDATE test_cases SET "automationTestCoverage" = 'auto' WHERE id = 3`,
      );
      expect(
        await service.captureProject(1, new Date('2026-10-08T18:00:00Z')),
      ).toBe('existing');
      expect(
        (await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 }))
          .autoCount,
      ).toBe(2);
      const outcomes = await Promise.all([
        service.captureProject(1, new Date('2026-10-09T01:00:00Z')),
        service.captureProject(1, new Date('2026-10-09T01:00:00Z')),
      ]);
      expect(outcomes.sort()).toEqual(['created', 'existing']);
      expect(
        await db.getRepository(Snapshot).count({ where: { projectId: 1 } }),
      ).toBe(2);
    });
    it('reads saved points only within [from,to), with missing-day and null-latest states', async () => {
      const h = await reader.history(1, {
        from: '2026-10-07T00:00:00Z',
        to: '2026-10-10T00:00:00Z',
      });
      expect(h.points.map((p) => p.autoCount)).toEqual([2, 3]);
      expect(h.latest?.captureDate).toBe('2026-10-09');
      expect(h.metadata.missingDays).toEqual(['2026-10-07']);
      expect(h.metadata.partialHistory).toBe(true);
      const empty = await reader.history(1, {
        from: '2026-10-10T00:00:00Z',
        to: '2026-10-11T00:00:00Z',
      });
      expect(empty.latest).toBeNull();
      const noCases = await reader.history(2, {
        from: '2026-10-08T00:00:00Z',
        to: '2026-10-09T00:00:00Z',
      });
      expect(noCases.latest?.coveragePercent).toBeNull();
      await db.getRepository(Snapshot).insert({
        projectId: 1,
        captureDate: '2026-10-10',
        calculatedAt: new Date('2026-10-10T01:00:00Z'),
        definitionVersion: 2,
        source: 'test_cases',
        eligibleCount: 1,
        autoCount: 1,
        categoryCounts: {
          auto: 1,
          manual: 0,
          modified: 0,
          stale: 0,
          skipped: 0,
          other: 0,
          unknown: 0,
        },
        coveragePercent: '100.0000',
        availability: 'ready',
        complete: true,
      });
      const versionOne = await reader.history(1, {
        from: '2026-10-08T00:00:00Z',
        to: '2026-10-11T00:00:00Z',
      });
      expect(versionOne.points.map((point) => point.definitionVersion)).toEqual(
        [1, 1],
      );
      expect(versionOne.latest?.captureDate).toBe('2026-10-09');
      expect(versionOne.metadata.missingDays).toEqual(['2026-10-10']);
    });
    it('reverses the snapshot migration', async () => {
      await migration.down(db.createQueryRunner());
      expect(
        (
          await db.query(
            "SELECT to_regclass('project_test_coverage_snapshots') AS name",
          )
        )[0].name,
      ).toBeNull();
    });
  },
);
