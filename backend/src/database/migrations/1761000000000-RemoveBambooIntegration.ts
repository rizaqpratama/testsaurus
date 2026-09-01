import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Retires Bamboo while preserving test runs, executions, items, snapshots,
 * artifacts, ingests, and audit logs. The structural down migration recreates
 * empty Bamboo storage only; production rollback requires a database backup.
 */
export class RemoveBambooIntegration1761000000000 implements MigrationInterface {
  name = 'RemoveBambooIntegration1761000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "test_run_executions"
      SET "trigger" = 'legacy'
      WHERE "trigger" = 'bamboo'
    `);
    await queryRunner.query(`
      UPDATE "test_runs"
      SET "scopeFilter" = "scopeFilter" - 'integrationProvider'
      WHERE "scopeFilter" ->> 'integrationProvider' = 'bamboo'
    `);
    await queryRunner.query(`DELETE FROM "schedules" WHERE "jobType" = 'bamboo-sync'`);

    await queryRunner.query(`ALTER TABLE "test_runs" DROP CONSTRAINT IF EXISTS "FK_test_runs_testSuiteBambooPlanId"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "testSuiteBambooPlanId"`);

    await queryRunner.query(`ALTER TABLE "test_run_bamboo_builds" DROP CONSTRAINT IF EXISTS "FK_test_run_bamboo_builds_testRunExecutionId_executions_id"`);
    await queryRunner.query(`ALTER TABLE "test_run_bamboo_builds" DROP CONSTRAINT IF EXISTS "FK_test_run_bamboo_builds_testRunId"`);
    await queryRunner.query(`DROP TABLE "test_run_bamboo_builds"`);

    await queryRunner.query(`ALTER TABLE "test_suite_bamboo_plans" DROP CONSTRAINT IF EXISTS "FK_test_suite_bamboo_plans_suiteId"`);
    await queryRunner.query(`DROP TABLE "test_suite_bamboo_plans"`);

    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "bambooToken"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "bambooPlanUrl"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "bambooBuildUrl"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "bambooPlanUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "bambooBuildUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bambooToken" text`);

    await queryRunner.query(`
      CREATE TABLE "test_suite_bamboo_plans" (
        "id" SERIAL NOT NULL,
        "suiteId" integer NOT NULL,
        "name" character varying NOT NULL,
        "planKey" character varying NOT NULL,
        "isDefault" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_suite_bamboo_plans_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "test_suite_bamboo_plans"
      ADD CONSTRAINT "FK_test_suite_bamboo_plans_suiteId"
      FOREIGN KEY ("suiteId") REFERENCES "test_suites"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "testSuiteBambooPlanId" integer`);
    await queryRunner.query(`
      ALTER TABLE "test_runs"
      ADD CONSTRAINT "FK_test_runs_testSuiteBambooPlanId"
      FOREIGN KEY ("testSuiteBambooPlanId") REFERENCES "test_suite_bamboo_plans"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      CREATE TABLE "test_run_bamboo_builds" (
        "id" SERIAL NOT NULL,
        "testRunId" integer NOT NULL,
        "testRunExecutionId" integer NOT NULL,
        "planKey" character varying NOT NULL,
        "buildNumber" character varying,
        "buildResultKey" character varying,
        "buildUrl" character varying,
        "queuedAt" TIMESTAMP,
        "triggeredByUserId" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_bamboo_builds_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_test_run_bamboo_builds_testRunExecutionId" UNIQUE ("testRunExecutionId")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds"
      ADD CONSTRAINT "FK_test_run_bamboo_builds_testRunId"
      FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds"
      ADD CONSTRAINT "FK_test_run_bamboo_builds_testRunExecutionId_executions_id"
      FOREIGN KEY ("testRunExecutionId") REFERENCES "test_run_executions"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      UPDATE "test_run_executions"
      SET "trigger" = 'bamboo'
      WHERE "trigger" = 'legacy'
    `);
  }
}
