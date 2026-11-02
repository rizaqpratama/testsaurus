import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Retain old definitions while allowing a corrected capture on the same UTC day. */
export class VersionCoverageSnapshots1793200000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE UNIQUE INDEX IF NOT EXISTS coverage_snapshot_project_day_version ON project_test_coverage_snapshots ("projectId", "captureDate", "definitionVersion")');
    // Some databases already applied versioned uniqueness under an earlier migration.
    // Do not trust the name alone: an incompatible or partial index is not equivalent.
    const [index] = await q.query(`SELECT
      i.indisunique AND i.indisvalid AND i.indisready
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND i.indnkeyatts = 3 AND i.indnatts = 3
      AND (SELECT array_agg(a.attname::text ORDER BY k.position)
        FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, position)
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
      ) = ARRAY['projectId', 'captureDate', 'definitionVersion']::text[] AS compatible
      FROM pg_index i
      WHERE i.indexrelid = to_regclass('coverage_snapshot_project_day_version')
        AND i.indrelid = 'project_test_coverage_snapshots'::regclass`);
    if (!index?.compatible) {
      throw new Error('Coverage snapshot index coverage_snapshot_project_day_version has an incompatible definition; expected a valid, unfiltered unique index on (projectId, captureDate, definitionVersion).');
    }
    await q.query('DROP INDEX IF EXISTS coverage_snapshot_project_day');
    await q.query('ALTER TABLE project_test_coverage_snapshots ALTER COLUMN "definitionVersion" SET DEFAULT 2');
  }

  async down(q: QueryRunner): Promise<void> {
    // Check before any schema mutation. Restoring the old key must never delete history.
    const duplicates = await q.query(`SELECT 1 FROM project_test_coverage_snapshots
      GROUP BY "projectId", "captureDate" HAVING COUNT(*) > 1 LIMIT 1`);
    if (duplicates.length) {
      throw new Error('Cannot revert coverage snapshot versioning: multiple definitions exist for a project/day. Preserve or archive that history before reverting.');
    }
    await q.query('CREATE UNIQUE INDEX coverage_snapshot_project_day ON project_test_coverage_snapshots ("projectId", "captureDate")');
    await q.query('DROP INDEX coverage_snapshot_project_day_version');
    await q.query('ALTER TABLE project_test_coverage_snapshots ALTER COLUMN "definitionVersion" SET DEFAULT 1');
  }
}
