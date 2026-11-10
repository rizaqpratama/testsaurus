import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendTestRunsForSuiteExecution1749000000000 implements MigrationInterface {
  name = 'ExtendTestRunsForSuiteExecution1749000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "testSuiteId" integer`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "executionMode" character varying NOT NULL DEFAULT 'manual'`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "scope" character varying NOT NULL DEFAULT 'full'`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "scopeFilter" jsonb`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "branch" character varying`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "commit" character varying`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "githubRunId" character varying`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "githubWorkflowUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "callbackReceivedAt" TIMESTAMP`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "finishedAt" TIMESTAMP`);

    await queryRunner.query(`
      UPDATE "test_runs" tr
      SET "testSuiteId" = ts."id"
      FROM "test_suites" ts
      WHERE tr."projectId" = ts."projectId"
        AND ts."isDefault" = true
        AND tr."testSuiteId" IS NULL
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_runs_testSuiteId" ON "test_runs" ("testSuiteId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_runs_executionMode" ON "test_runs" ("executionMode")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_runs_scope" ON "test_runs" ("scope")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_runs_githubRunId" ON "test_runs" ("githubRunId")`);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_test_runs_testSuiteId'
        ) THEN
          ALTER TABLE "test_runs"
          ADD CONSTRAINT "FK_test_runs_testSuiteId"
          FOREIGN KEY ("testSuiteId") REFERENCES "test_suites"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_run_snapshots" (
        "id" SERIAL PRIMARY KEY,
        "testRunId" integer NOT NULL,
        "testCaseId" integer,
        "snapshotTitle" character varying NOT NULL,
        "snapshotSteps" jsonb,
        "snapshotTags" jsonb,
        "snapshotFolderId" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_run_snapshots_testRunId" ON "test_run_snapshots" ("testRunId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_run_snapshots_testRunId_testCaseId" ON "test_run_snapshots" ("testRunId", "testCaseId")`);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_test_run_snapshots_testRunId'
        ) THEN
          ALTER TABLE "test_run_snapshots"
          ADD CONSTRAINT "FK_test_run_snapshots_testRunId"
          FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_test_run_snapshots_testCaseId'
        ) THEN
          ALTER TABLE "test_run_snapshots"
          ADD CONSTRAINT "FK_test_run_snapshots_testCaseId"
          FOREIGN KEY ("testCaseId") REFERENCES "test_cases"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "testRunSnapshotId" integer`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "snapshotTitle" character varying`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "snapshotSteps" jsonb`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "snapshotTags" jsonb`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "snapshotFolderId" integer`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "duration" integer`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "errorLog" text`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "errorStack" text`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "retryCount" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "attachments" jsonb`);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_run_items_testRunSnapshotId" ON "test_run_items" ("testRunSnapshotId")`);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_test_run_items_testRunSnapshotId'
        ) THEN
          ALTER TABLE "test_run_items"
          ADD CONSTRAINT "FK_test_run_items_testRunSnapshotId"
          FOREIGN KEY ("testRunSnapshotId") REFERENCES "test_run_snapshots"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT IF EXISTS "FK_test_run_items_testRunSnapshotId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_run_items_testRunSnapshotId"`);

    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "attachments"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "retryCount"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "errorStack"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "errorLog"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "duration"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "snapshotFolderId"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "snapshotTags"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "snapshotSteps"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "snapshotTitle"`);
    await queryRunner.query(`ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "testRunSnapshotId"`);

    await queryRunner.query(`ALTER TABLE "test_run_snapshots" DROP CONSTRAINT IF EXISTS "FK_test_run_snapshots_testCaseId"`);
    await queryRunner.query(`ALTER TABLE "test_run_snapshots" DROP CONSTRAINT IF EXISTS "FK_test_run_snapshots_testRunId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_run_snapshots_testRunId_testCaseId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_run_snapshots_testRunId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_snapshots"`);

    await queryRunner.query(`ALTER TABLE "test_runs" DROP CONSTRAINT IF EXISTS "FK_test_runs_testSuiteId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_runs_githubRunId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_runs_scope"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_runs_executionMode"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_runs_testSuiteId"`);

    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "finishedAt"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "startedAt"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "callbackReceivedAt"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "githubWorkflowUrl"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "githubRunId"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "commit"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "branch"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "scopeFilter"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "scope"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "executionMode"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "testSuiteId"`);
  }
}
