import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExecutionLayoutToAutomationConfigs1761500000000 implements MigrationInterface {
  name = 'AddExecutionLayoutToAutomationConfigs1761500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      ADD COLUMN "executionLayout" jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      DROP COLUMN IF EXISTS "executionLayout"
    `);
  }
}
