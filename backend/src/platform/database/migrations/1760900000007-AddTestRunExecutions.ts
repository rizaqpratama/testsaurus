import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes test-run executions first-class: each run owns N execution builds and
 * every item/snapshot/bamboo-build row belongs to one execution. Existing runs
 * are backfilled as execution #1 (their current state).
 *
 * NOTE: down() is lossy for runs with more than one execution — items,
 * snapshots and bamboo builds of non-current executions are deleted, since the
 * pre-execution schema can only hold a single result set per run.
 */
export class AddTestRunExecutions1760900000007 implements MigrationInterface {
  name = 'AddTestRunExecutions1760900000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_run_executions" (
        "id" SERIAL NOT NULL,
        "testRunId" integer NOT NULL,
        "executionIndex" integer NOT NULL,
        "status" character varying NOT NULL DEFAULT 'not_started',
        "trigger" character varying NOT NULL DEFAULT 'manual',
        "branch" character varying,
        "commit" character varying,
        "githubRunId" character varying,
        "githubWorkflowUrl" character varying,
        "githubCheckRunId" character varying,
        "githubActorUserId" integer,
        "createdByUserId" integer,
        "callbackReceivedAt" TIMESTAMP,
        "startedAt" TIMESTAMP,
        "finishedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_executions_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_run_executions_testRunId"
      ON "test_run_executions" ("testRunId")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_test_run_executions_testRunId_executionIndex"
      ON "test_run_executions" ("testRunId", "executionIndex")
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
      ADD CONSTRAINT "FK_test_run_executions_testRunId_test_runs_id"
      FOREIGN KEY ("testRunId")
      REFERENCES "test_runs"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);

    // Backfill: every existing run becomes execution #1 carrying its current state.
    await queryRunner.query(`
      INSERT INTO "test_run_executions" (
        "testRunId", "executionIndex", "status", "trigger", "branch", "commit",
        "githubRunId", "githubWorkflowUrl", "githubCheckRunId", "githubActorUserId",
        "callbackReceivedAt", "startedAt", "finishedAt", "createdAt", "updatedAt"
      )
      SELECT r."id", 1, r."status",
        CASE
          WHEN EXISTS (SELECT 1 FROM "test_run_bamboo_builds" b WHERE b."testRunId" = r."id") THEN 'bamboo'
          WHEN r."githubRunId" IS NOT NULL OR r."executionMode" = 'automated' THEN 'github'
          ELSE 'manual'
        END,
        r."branch", r."commit",
        r."githubRunId", r."githubWorkflowUrl", r."githubCheckRunId", r."githubActorUserId",
        r."callbackReceivedAt", r."startedAt", r."finishedAt", r."createdAt", r."updatedAt"
      FROM "test_runs" r
    `);

    // test_runs.currentExecutionId → the backfilled execution #1
    await queryRunner.query(`
      ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "currentExecutionId" integer
    `);
    await queryRunner.query(`
      UPDATE "test_runs"
      SET "currentExecutionId" = e."id"
      FROM "test_run_executions" e
      WHERE e."testRunId" = "test_runs"."id" AND e."executionIndex" = 1
    `);
    await queryRunner.query(`
      ALTER TABLE "test_runs"
      ADD CONSTRAINT "FK_test_runs_currentExecutionId_test_run_executions_id"
      FOREIGN KEY ("currentExecutionId")
      REFERENCES "test_run_executions"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);

    // test_run_items.testRunExecutionId
    await queryRunner.query(`
      ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "testRunExecutionId" integer
    `);
    await queryRunner.query(`
      UPDATE "test_run_items"
      SET "testRunExecutionId" = e."id"
      FROM "test_run_executions" e
      WHERE e."testRunId" = "test_run_items"."testRunId" AND e."executionIndex" = 1
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_items" ALTER COLUMN "testRunExecutionId" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_items"
      ADD CONSTRAINT "FK_test_run_items_testRunExecutionId_test_run_executions_id"
      FOREIGN KEY ("testRunExecutionId")
      REFERENCES "test_run_executions"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_run_items_testRunExecutionId"
      ON "test_run_items" ("testRunExecutionId")
    `);

    // test_run_snapshots.testRunExecutionId
    await queryRunner.query(`
      ALTER TABLE "test_run_snapshots" ADD COLUMN IF NOT EXISTS "testRunExecutionId" integer
    `);
    await queryRunner.query(`
      UPDATE "test_run_snapshots"
      SET "testRunExecutionId" = e."id"
      FROM "test_run_executions" e
      WHERE e."testRunId" = "test_run_snapshots"."testRunId" AND e."executionIndex" = 1
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_snapshots" ALTER COLUMN "testRunExecutionId" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_snapshots"
      ADD CONSTRAINT "FK_test_run_snapshots_testRunExecutionId_test_run_executions_id"
      FOREIGN KEY ("testRunExecutionId")
      REFERENCES "test_run_executions"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_run_snapshots_testRunExecutionId"
      ON "test_run_snapshots" ("testRunExecutionId")
    `);

    // test_run_bamboo_builds: one row per execution instead of one per run
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds" ADD COLUMN IF NOT EXISTS "testRunExecutionId" integer
    `);
    await queryRunner.query(`
      UPDATE "test_run_bamboo_builds"
      SET "testRunExecutionId" = e."id"
      FROM "test_run_executions" e
      WHERE e."testRunId" = "test_run_bamboo_builds"."testRunId" AND e."executionIndex" = 1
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds" ALTER COLUMN "testRunExecutionId" SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds" DROP CONSTRAINT IF EXISTS "UQ_test_run_bamboo_builds_testRunId"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds"
      ADD CONSTRAINT "UQ_test_run_bamboo_builds_testRunExecutionId" UNIQUE ("testRunExecutionId")
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds"
      ADD CONSTRAINT "FK_test_run_bamboo_builds_testRunExecutionId_executions_id"
      FOREIGN KEY ("testRunExecutionId")
      REFERENCES "test_run_executions"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);

    // test_run_ingests: record which execution an ingest landed on (nullable)
    await queryRunner.query(`
      ALTER TABLE "test_run_ingests" ADD COLUMN IF NOT EXISTS "testRunExecutionId" integer
    `);
    await queryRunner.query(`
      UPDATE "test_run_ingests"
      SET "testRunExecutionId" = e."id"
      FROM "test_run_executions" e
      WHERE e."testRunId" = "test_run_ingests"."testRunId" AND e."executionIndex" = 1
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_ingests"
      ADD CONSTRAINT "FK_test_run_ingests_testRunExecutionId_test_run_executions_id"
      FOREIGN KEY ("testRunExecutionId")
      REFERENCES "test_run_executions"("id")
      ON DELETE SET NULL
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Lossy: keep only the current execution's rows (single-result-set schema).
    await queryRunner.query(`
      DELETE FROM "test_run_items"
      WHERE "testRunExecutionId" NOT IN (
        SELECT "currentExecutionId" FROM "test_runs" WHERE "currentExecutionId" IS NOT NULL
      )
    `);
    await queryRunner.query(`
      DELETE FROM "test_run_snapshots"
      WHERE "testRunExecutionId" NOT IN (
        SELECT "currentExecutionId" FROM "test_runs" WHERE "currentExecutionId" IS NOT NULL
      )
    `);
    await queryRunner.query(`
      DELETE FROM "test_run_bamboo_builds"
      WHERE "testRunExecutionId" NOT IN (
        SELECT "currentExecutionId" FROM "test_runs" WHERE "currentExecutionId" IS NOT NULL
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_ingests" DROP CONSTRAINT IF EXISTS "FK_test_run_ingests_testRunExecutionId_test_run_executions_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_ingests" DROP COLUMN IF EXISTS "testRunExecutionId"
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds" DROP CONSTRAINT IF EXISTS "FK_test_run_bamboo_builds_testRunExecutionId_executions_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds" DROP CONSTRAINT IF EXISTS "UQ_test_run_bamboo_builds_testRunExecutionId"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds" DROP COLUMN IF EXISTS "testRunExecutionId"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds"
      ADD CONSTRAINT "UQ_test_run_bamboo_builds_testRunId" UNIQUE ("testRunId")
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_snapshots" DROP CONSTRAINT IF EXISTS "FK_test_run_snapshots_testRunExecutionId_test_run_executions_id"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_snapshots_testRunExecutionId"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_snapshots" DROP COLUMN IF EXISTS "testRunExecutionId"
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_items" DROP CONSTRAINT IF EXISTS "FK_test_run_items_testRunExecutionId_test_run_executions_id"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_items_testRunExecutionId"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "testRunExecutionId"
    `);

    await queryRunner.query(`
      ALTER TABLE "test_runs" DROP CONSTRAINT IF EXISTS "FK_test_runs_currentExecutionId_test_run_executions_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "currentExecutionId"
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_executions" DROP CONSTRAINT IF EXISTS "FK_test_run_executions_testRunId_test_runs_id"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_executions_testRunId_executionIndex"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_executions_testRunId"
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS "test_run_executions"
    `);
  }
}
