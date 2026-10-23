import { MigrationInterface, QueryRunner } from 'typeorm';

export class VersionTestCoverageSnapshotUniqueness1792713600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // Preserve every old capture while allowing a new definition on the same day.
    await q.query(
      'CREATE UNIQUE INDEX coverage_snapshot_project_day_version ON project_test_coverage_snapshots ("projectId", "captureDate", "definitionVersion")',
    );
    await q.query('DROP INDEX coverage_snapshot_project_day');
  }

  async down(q: QueryRunner): Promise<void> {
    // Prevent writes between the duplicate check and restoring the old index.
    // TypeORM runs migrations in a transaction by default.
    await q.query('LOCK TABLE project_test_coverage_snapshots IN SHARE ROW EXCLUSIVE MODE');
    const duplicates = await q.query(`
      SELECT 1 FROM project_test_coverage_snapshots
      GROUP BY "projectId", "captureDate"
      HAVING COUNT(*) > 1
      LIMIT 1
    `);
    if (duplicates.length) {
      throw new Error(
        'Cannot restore daily coverage uniqueness: multiple definition versions exist for the same project/day. Archive and explicitly resolve those rows before retrying rollback; no snapshots have been deleted.',
      );
    }
    await q.query(
      'CREATE UNIQUE INDEX coverage_snapshot_project_day ON project_test_coverage_snapshots ("projectId", "captureDate")',
    );
    await q.query('DROP INDEX coverage_snapshot_project_day_version');
  }
}
