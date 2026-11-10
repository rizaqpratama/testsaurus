import { MigrationInterface, QueryRunner } from 'typeorm';

export class TrackAttemptReportFailures1793000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_run_attempts ADD COLUMN "reportError" text`);
    await q.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_attempt_artifact" ON test_run_artifacts ("executionAttemptId", "testRunItemId", "storedName") WHERE "executionAttemptId" IS NOT NULL`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_run_attempts DROP COLUMN "reportError"`);
  }
}
