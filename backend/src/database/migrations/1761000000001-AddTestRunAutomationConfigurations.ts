import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Separates the editable configuration for the next automated execution from
 * immutable execution snapshots. Existing automated runs are seeded from their
 * current run/execution state so the migration is behavior-preserving.
 */
export class AddTestRunAutomationConfigurations1761000000001 implements MigrationInterface {
  name = 'AddTestRunAutomationConfigurations1761000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "test_run_automation_configs" (
        "testRunId" integer NOT NULL,
        "testSuiteWorkflowId" integer,
        "branch" character varying NOT NULL,
        "commit" character varying,
        "version" integer NOT NULL DEFAULT 1,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_automation_configs_testRunId" PRIMARY KEY ("testRunId"),
        CONSTRAINT "FK_test_run_automation_configs_testRunId"
          FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_test_run_automation_configs_workflowId"
          FOREIGN KEY ("testSuiteWorkflowId") REFERENCES "test_suite_workflows"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_test_run_automation_configs_workflowId"
      ON "test_run_automation_configs" ("testSuiteWorkflowId")
    `);

    await queryRunner.query(`
      CREATE TABLE "test_run_configured_test_cases" (
        "testRunId" integer NOT NULL,
        "testCaseId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_configured_test_cases" PRIMARY KEY ("testRunId", "testCaseId"),
        CONSTRAINT "FK_test_run_configured_cases_testRunId"
          FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_test_run_configured_cases_testCaseId"
          FOREIGN KEY ("testCaseId") REFERENCES "test_cases"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_test_run_configured_cases_testRunId"
      ON "test_run_configured_test_cases" ("testRunId")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_test_run_configured_cases_testCaseId"
      ON "test_run_configured_test_cases" ("testCaseId")
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
        ADD COLUMN "configurationVersion" integer,
        ADD COLUMN "testSuiteWorkflowId" integer,
        ADD COLUMN "workflowName" character varying,
        ADD COLUMN "githubRepoOwner" character varying,
        ADD COLUMN "githubRepoName" character varying,
        ADD COLUMN "githubWorkflowFile" character varying
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
      ADD CONSTRAINT "FK_test_run_executions_workflowId"
      FOREIGN KEY ("testSuiteWorkflowId") REFERENCES "test_suite_workflows"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_test_run_executions_workflowId"
      ON "test_run_executions" ("testSuiteWorkflowId")
    `);

    await queryRunner.query(`
      INSERT INTO "test_run_automation_configs" (
        "testRunId", "testSuiteWorkflowId", "branch", "commit", "version", "createdAt", "updatedAt"
      )
      SELECT r."id", r."testSuiteWorkflowId",
        COALESCE(NULLIF(BTRIM(r."branch"), ''), NULLIF(BTRIM(w."defaultBranch"), ''), 'main'),
        NULLIF(BTRIM(r."commit"), ''), 1, r."createdAt", r."updatedAt"
      FROM "test_runs" r
      LEFT JOIN "test_suite_workflows" w ON w."id" = r."testSuiteWorkflowId"
      WHERE r."executionMode" = 'automated'
    `);

    await queryRunner.query(`
      INSERT INTO "test_run_configured_test_cases" ("testRunId", "testCaseId")
      SELECT DISTINCT r."id", i."testCaseId"
      FROM "test_runs" r
      JOIN "test_run_items" i
        ON i."testRunId" = r."id"
       AND (r."currentExecutionId" IS NULL OR i."testRunExecutionId" = r."currentExecutionId")
      WHERE r."executionMode" = 'automated'
      ON CONFLICT DO NOTHING
    `);

    await queryRunner.query(`
      UPDATE "test_run_executions" e
      SET "configurationVersion" = 1,
          "testSuiteWorkflowId" = r."testSuiteWorkflowId",
          "workflowName" = w."name",
          "githubRepoOwner" = p."githubRepoOwner",
          "githubRepoName" = w."githubRepoName",
          "githubWorkflowFile" = w."workflowFile"
      FROM "test_runs" r
      LEFT JOIN "test_suite_workflows" w ON w."id" = r."testSuiteWorkflowId"
      LEFT JOIN "projects" p ON p."id" = r."projectId"
      WHERE e."testRunId" = r."id" AND r."executionMode" = 'automated'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_run_executions_workflowId"`);
    await queryRunner.query(`ALTER TABLE "test_run_executions" DROP CONSTRAINT IF EXISTS "FK_test_run_executions_workflowId"`);
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
        DROP COLUMN IF EXISTS "githubWorkflowFile",
        DROP COLUMN IF EXISTS "githubRepoName",
        DROP COLUMN IF EXISTS "githubRepoOwner",
        DROP COLUMN IF EXISTS "workflowName",
        DROP COLUMN IF EXISTS "testSuiteWorkflowId",
        DROP COLUMN IF EXISTS "configurationVersion"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_configured_test_cases"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_automation_configs"`);
  }
}
