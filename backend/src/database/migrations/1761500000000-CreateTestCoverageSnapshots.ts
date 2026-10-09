import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestCoverageSnapshots1761500000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE project_test_coverage_snapshots (
      id SERIAL PRIMARY KEY,
      "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      "captureDate" date NOT NULL,
      "calculatedAt" timestamptz NOT NULL,
      "definitionVersion" integer NOT NULL DEFAULT 1,
      source varchar NOT NULL DEFAULT 'test_cases',
      "eligibleCount" integer NOT NULL,
      "autoCount" integer NOT NULL,
      "categoryCounts" jsonb NOT NULL,
      "coveragePercent" numeric(7,4),
      availability varchar NOT NULL,
      complete boolean NOT NULL DEFAULT true,
      CONSTRAINT coverage_snapshot_counts CHECK ("eligibleCount" >= 0 AND "autoCount" >= 0 AND "autoCount" <= "eligibleCount"),
      CONSTRAINT coverage_snapshot_availability CHECK (("eligibleCount" = 0 AND "coveragePercent" IS NULL AND availability = 'no_eligible_cases') OR ("eligibleCount" > 0 AND "coveragePercent" IS NOT NULL AND availability = 'ready'))
    )`);
    await q.query(
      'CREATE UNIQUE INDEX coverage_snapshot_project_day ON project_test_coverage_snapshots ("projectId", "captureDate")',
    );
    await q.query(
      'CREATE INDEX coverage_snapshot_project_time ON project_test_coverage_snapshots ("projectId", "calculatedAt")',
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE project_test_coverage_snapshots');
  }
}
