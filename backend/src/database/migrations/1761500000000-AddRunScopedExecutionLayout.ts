import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRunScopedExecutionLayout1761500000000 implements MigrationInterface {
  name = 'AddRunScopedExecutionLayout1761500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      ADD COLUMN IF NOT EXISTS "executionLayout" jsonb
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
      ADD COLUMN IF NOT EXISTS "jobPlanKey" character varying
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
      ADD COLUMN IF NOT EXISTS "jobPlanYaml" text
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
      DROP COLUMN IF EXISTS "jobPlanYaml"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_executions"
      DROP COLUMN IF EXISTS "jobPlanKey"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      DROP COLUMN IF EXISTS "executionLayout"
    `);
  }
}
