import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { RequireManualRepairPublication1791920000000 } from '../database/migrations/1791920000000-RequireManualRepairPublication';

const databaseUrl = process.env.REPAIR_TEST_DATABASE_URL;
const postgres = databaseUrl ? describe : describe.skip;
postgres('manual PR transition (PostgreSQL temporary tables)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  beforeAll(async () => { source = new DataSource({ type: 'postgres', url: databaseUrl }); await source.initialize(); });
  beforeEach(async () => {
    runner = source.createQueryRunner(); await runner.connect(); await runner.startTransaction();
    await runner.query('SET LOCAL search_path = pg_temp');
    await runner.query(`CREATE TEMP TABLE automation_repair_jobs (id int, "publicationStatus" text,
      "publicationLeaseToken" text, "publicationLeaseExpiresAt" timestamp, "pullRequestUrl" text,
      "patchDiff" text, "publicationCommit" text) ON COMMIT DROP`);
    await runner.query(`INSERT INTO automation_repair_jobs VALUES
      (1,'pending','lease',NOW(),NULL,'saved patch','saved commit'),
      (2,'publishing','lease',NOW(),NULL,'second patch','second commit'),
      (3,'published',NULL,NULL,'https://github.com/team/repo/pull/1','published patch','published commit'),
      (4,'failed',NULL,NULL,NULL,'retry patch','retry commit')`);
  });
  afterEach(async () => { await runner.rollbackTransaction(); await runner.release(); });
  afterAll(async () => { await source.destroy(); });
  it('retains patches and published PRs while old automatic work waits for a new request', async () => {
    const migration = new RequireManualRepairPublication1791920000000();
    await migration.up(runner);
    const rows = await runner.query('SELECT * FROM automation_repair_jobs ORDER BY id');
    expect(rows[0]).toMatchObject({ publicationStatus: 'off', publicationRequestedAt: null, publicationLeaseToken: null, publicationLeaseExpiresAt: null, patchDiff: 'saved patch', publicationCommit: 'saved commit' });
    expect(rows[1]).toMatchObject({ publicationStatus: 'off', publicationRequestedAt: null, patchDiff: 'second patch', publicationCommit: 'second commit' });
    expect(rows[2]).toMatchObject({ publicationStatus: 'published', pullRequestUrl: 'https://github.com/team/repo/pull/1' });
    expect(rows[3]).toMatchObject({ publicationStatus: 'failed', patchDiff: 'retry patch' });
    await migration.down(runner);
    expect((await runner.query('SELECT "publicationStatus" FROM automation_repair_jobs WHERE id=1'))[0].publicationStatus).toBe('off');
  });
});
