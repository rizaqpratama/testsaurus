import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSuiteWorkflowsAndBambooPlans1750300000000 implements MigrationInterface {
  name = 'AddSuiteWorkflowsAndBambooPlans1750300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_suite_workflows" (
        "id" SERIAL NOT NULL,
        "suiteId" integer NOT NULL,
        "name" character varying NOT NULL,
        "workflowFile" character varying NOT NULL,
        "isDefault" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_suite_workflows_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "test_suite_workflows"
      ADD CONSTRAINT "FK_test_suite_workflows_suiteId"
      FOREIGN KEY ("suiteId") REFERENCES "test_suites"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_suite_bamboo_plans" (
        "id" SERIAL NOT NULL,
        "suiteId" integer NOT NULL,
        "name" character varying NOT NULL,
        "planKey" character varying NOT NULL,
        "planUrl" character varying,
        "buildUrl" character varying,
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

    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "testSuiteWorkflowId" integer`);
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "testSuiteBambooPlanId" integer`);
    await queryRunner.query(`
      ALTER TABLE "test_runs"
      ADD CONSTRAINT "FK_test_runs_testSuiteWorkflowId"
      FOREIGN KEY ("testSuiteWorkflowId") REFERENCES "test_suite_workflows"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "test_runs"
      ADD CONSTRAINT "FK_test_runs_testSuiteBambooPlanId"
      FOREIGN KEY ("testSuiteBambooPlanId") REFERENCES "test_suite_bamboo_plans"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      INSERT INTO "test_suite_workflows" ("suiteId", "name", "workflowFile", "isDefault")
      SELECT ts."id", 'Default Workflow', ts."workflowFile", true
      FROM "test_suites" ts
      WHERE ts."workflowFile" IS NOT NULL
        AND ts."workflowFile" <> ''
        AND NOT EXISTS (
          SELECT 1 FROM "test_suite_workflows" w WHERE w."suiteId" = ts."id"
        )
    `);

    await queryRunner.query(`
      INSERT INTO "test_suite_bamboo_plans" ("suiteId", "name", "planKey", "planUrl", "buildUrl", "isDefault")
      SELECT ts."id", 'Default Bamboo Plan',
        COALESCE(NULLIF(regexp_replace(ts."bambooPlanUrl", '^.*?/browse/([^/?#]+).*$','\\1'), ''), 'UNKNOWN'),
        ts."bambooPlanUrl",
        ts."bambooBuildUrl",
        true
      FROM "test_suites" ts
      WHERE (ts."bambooPlanUrl" IS NOT NULL AND ts."bambooPlanUrl" <> '')
         OR (ts."bambooBuildUrl" IS NOT NULL AND ts."bambooBuildUrl" <> '')
        AND NOT EXISTS (
          SELECT 1 FROM "test_suite_bamboo_plans" p WHERE p."suiteId" = ts."id"
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_runs" DROP CONSTRAINT IF EXISTS "FK_test_runs_testSuiteBambooPlanId"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP CONSTRAINT IF EXISTS "FK_test_runs_testSuiteWorkflowId"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "testSuiteBambooPlanId"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "testSuiteWorkflowId"`);

    await queryRunner.query(`ALTER TABLE "test_suite_bamboo_plans" DROP CONSTRAINT IF EXISTS "FK_test_suite_bamboo_plans_suiteId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_suite_bamboo_plans"`);

    await queryRunner.query(`ALTER TABLE "test_suite_workflows" DROP CONSTRAINT IF EXISTS "FK_test_suite_workflows_suiteId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_suite_workflows"`);
  }
}
