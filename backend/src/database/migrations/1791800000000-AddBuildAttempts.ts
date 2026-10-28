import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBuildAttempts1791800000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // Early #184 installations used this name for a report dispatch fence.
    // Preserve it separately before installing the now-retired build-attempt FK.
    await q.query(`DO $$ BEGIN
      IF to_regclass('test_run_report_states') IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'test_run_ingests' AND column_name = 'executionAttemptId'
      ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'test_run_ingests' AND column_name = 'reportAttemptId'
      ) THEN
        ALTER TABLE test_run_ingests RENAME COLUMN "executionAttemptId" TO "reportAttemptId";
      END IF;
    END $$`);
    await q.query(`CREATE TABLE test_run_attempts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "testRunId" integer NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      "testRunExecutionId" integer NOT NULL REFERENCES test_run_executions(id) ON DELETE CASCADE,
      "attemptNumber" integer NOT NULL, kind varchar NOT NULL, status varchar NOT NULL,
      "selectedRefs" jsonb NOT NULL, results jsonb NOT NULL DEFAULT '[]',
      "jobPlanYaml" text, "sourceRevision" text, "githubRunId" text, "githubWorkflowUrl" text,
      "sourceDigest" text, "rawArtifact" text, diagnostics jsonb, "cumulativeReports" jsonb,
      "createdAt" timestamp NOT NULL DEFAULT now(), "finishedAt" timestamp,
      UNIQUE ("testRunExecutionId", "attemptNumber")
    )`);
    await q.query(`CREATE UNIQUE INDEX "UQ_active_build_attempt" ON test_run_attempts ("testRunExecutionId") WHERE status IN ('reserved', 'pending')`);
    await q.query(`ALTER TABLE test_run_ingests ADD COLUMN "executionAttemptId" uuid REFERENCES test_run_attempts(id) ON DELETE CASCADE`);
    await q.query(`ALTER TABLE test_run_artifacts ADD COLUMN "executionAttemptId" uuid REFERENCES test_run_attempts(id) ON DELETE CASCADE`);
    await q.query(`CREATE UNIQUE INDEX "UQ_attempt_artifact" ON test_run_artifacts ("executionAttemptId", "testRunItemId", "storedName") WHERE "executionAttemptId" IS NOT NULL`);
    await q.query(`ALTER TABLE test_run_items ADD COLUMN "effectiveAttemptId" uuid REFERENCES test_run_attempts(id) ON DELETE SET NULL`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_run_ingests DROP COLUMN "executionAttemptId"`);
    await q.query(`ALTER TABLE test_run_items DROP COLUMN "effectiveAttemptId"`);
    await q.query(`ALTER TABLE test_run_artifacts DROP COLUMN "executionAttemptId"`);
    await q.query(`DROP TABLE test_run_attempts`);
  }
}
