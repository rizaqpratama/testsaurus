import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { RepairDecisionsAndReviews1791980000000 } from './1791980000000-RepairDecisionsAndReviews';

const url = process.env.REPAIR_TEST_DATABASE_URL;
const describePostgres = url ? describe : describe.skip;
describePostgres('repair protocol migration (PostgreSQL)', () => {
  let source: DataSource, runner: QueryRunner;
  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url });
    await source.initialize();
  });
  beforeEach(async () => {
    runner = source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query('SET LOCAL search_path = pg_temp');
    for (const table of [
      'users',
      'projects',
      'test_runs',
      'automation_repair_attempts',
    ])
      await runner.query(
        `CREATE TEMP TABLE ${table} (id integer PRIMARY KEY) ON COMMIT DROP`,
      );
    await runner.query(
      `CREATE TEMP TABLE automation_repair_jobs (id integer PRIMARY KEY, "publicationStatus" varchar, "publicationError" text, triage jsonb, "patchDiff" text, "pullRequestUrl" text) ON COMMIT DROP`,
    );
    await runner.query(
      `INSERT INTO automation_repair_jobs VALUES (1, 'pending', null, null, 'historical patch', 'historical PR'), (2, 'published', null, null, 'published patch', 'published PR')`,
    );
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
  });
  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
  });
  it('pauses legacy publication while preserving historical proposals and supports rollback', async () => {
    const migration = new RepairDecisionsAndReviews1791980000000();
    await migration.up(runner);
    expect(
      await runner.query(
        'SELECT id, "publicationStatus", "patchDiff", "pullRequestUrl", "decisionContext" FROM automation_repair_jobs ORDER BY id',
      ),
    ).toEqual([
      {
        id: 1,
        publicationStatus: 'off',
        patchDiff: 'historical patch',
        pullRequestUrl: 'historical PR',
        decisionContext: null,
      },
      {
        id: 2,
        publicationStatus: 'published',
        patchDiff: 'published patch',
        pullRequestUrl: 'published PR',
        decisionContext: null,
      },
    ]);
    await migration.down(runner);
    expect(
      await runner.query(
        'SELECT "patchDiff" FROM automation_repair_jobs WHERE id=1',
      ),
    ).toEqual([{ patchDiff: 'historical patch' }]);
  });
});
