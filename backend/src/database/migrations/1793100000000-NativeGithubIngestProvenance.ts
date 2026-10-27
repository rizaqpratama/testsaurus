import { MigrationInterface, QueryRunner } from 'typeorm';

export class NativeGithubIngestProvenance1793100000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_run_executions ADD COLUMN IF NOT EXISTS "lastAcceptedGithubRunAttempt" integer`);
    await q.query(`ALTER TABLE test_run_executions ADD COLUMN IF NOT EXISTS "acceptedIngestId" integer`);

    await q.query(`ALTER TABLE test_run_ingests ADD COLUMN IF NOT EXISTS "githubRunAttempt" integer`);
    await q.query(`ALTER TABLE test_run_ingests ADD COLUMN IF NOT EXISTS "sourceDigest" text`);
    await q.query(`ALTER TABLE test_run_ingests ADD COLUMN IF NOT EXISTS "githubRunId" text`);
    await q.query(`ALTER TABLE test_run_ingests ADD COLUMN IF NOT EXISTS "rawArtifactKey" text`);

    await q.query(`ALTER TABLE test_run_artifacts ADD COLUMN IF NOT EXISTS "testRunIngestId" integer`);

    const attemptsTable = await q.query(
      `SELECT to_regclass('public.test_run_attempts') AS reg`,
    );
    if (attemptsTable[0]?.reg) {
      await q.query(`
        UPDATE test_run_artifacts a
        SET "testRunIngestId" = i.id
        FROM test_run_ingests i
        WHERE a."executionAttemptId" IS NOT NULL
          AND i."executionAttemptId" = a."executionAttemptId"
          AND a."testRunIngestId" IS NULL
      `);
    }

    await q.query(`DROP INDEX IF EXISTS "UQ_attempt_artifact"`);
    await q.query(`DROP INDEX IF EXISTS "UQ_active_build_attempt"`);

    await q.query(`ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "executionAttemptId"`);
    await q.query(`ALTER TABLE test_run_artifacts DROP COLUMN IF EXISTS "executionAttemptId"`);
    await q.query(`ALTER TABLE test_run_items DROP COLUMN IF EXISTS "effectiveAttemptId"`);
    await q.query(`DROP TABLE IF EXISTS test_run_attempts`);

    await q.query(`
      DO $$ BEGIN
        ALTER TABLE test_run_executions
          ADD CONSTRAINT "FK_test_run_executions_accepted_ingest"
          FOREIGN KEY ("acceptedIngestId") REFERENCES test_run_ingests(id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$
    `);
    await q.query(`
      DO $$ BEGIN
        ALTER TABLE test_run_artifacts
          ADD CONSTRAINT "FK_test_run_artifacts_ingest"
          FOREIGN KEY ("testRunIngestId") REFERENCES test_run_ingests(id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$
    `);

    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_ingest_artifact"
      ON test_run_artifacts ("testRunIngestId", "testRunItemId", "storedName")
      WHERE "testRunIngestId" IS NOT NULL
    `);
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_execution_github_attempt_ingest"
      ON test_run_ingests ("testRunExecutionId", "githubRunAttempt")
      WHERE "githubRunAttempt" IS NOT NULL
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "UQ_execution_github_attempt_ingest"`);
    await q.query(`DROP INDEX IF EXISTS "UQ_ingest_artifact"`);
    await q.query(`ALTER TABLE test_run_artifacts DROP CONSTRAINT IF EXISTS "FK_test_run_artifacts_ingest"`);
    await q.query(`ALTER TABLE test_run_executions DROP CONSTRAINT IF EXISTS "FK_test_run_executions_accepted_ingest"`);
    await q.query(`ALTER TABLE test_run_artifacts DROP COLUMN IF EXISTS "testRunIngestId"`);
    await q.query(`ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "rawArtifactKey"`);
    await q.query(`ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "githubRunId"`);
    await q.query(`ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "sourceDigest"`);
    await q.query(`ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "githubRunAttempt"`);
    await q.query(`ALTER TABLE test_run_executions DROP COLUMN IF EXISTS "acceptedIngestId"`);
    await q.query(`ALTER TABLE test_run_executions DROP COLUMN IF EXISTS "lastAcceptedGithubRunAttempt"`);
  }
}
