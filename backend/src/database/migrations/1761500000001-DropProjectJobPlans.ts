import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropProjectJobPlans1761500000001 implements MigrationInterface {
  name = 'DropProjectJobPlans1761500000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      DROP CONSTRAINT IF EXISTS "FK_test_run_automation_configs_jobPlanId"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_automation_configs_jobPlanId"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      DROP COLUMN IF EXISTS "jobPlanId"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_job_plans"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "project_job_plans" (
        "id" SERIAL NOT NULL,
        "projectId" integer NOT NULL,
        "key" character varying NOT NULL,
        "document" jsonb NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_job_plans" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_project_job_plans_project_key" UNIQUE ("projectId", "key")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      ADD COLUMN IF NOT EXISTS "jobPlanId" integer
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      ADD CONSTRAINT "FK_test_run_automation_configs_jobPlanId"
      FOREIGN KEY ("jobPlanId") REFERENCES "project_job_plans"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_run_automation_configs_jobPlanId"
      ON "test_run_automation_configs" ("jobPlanId")
    `);
  }
}
