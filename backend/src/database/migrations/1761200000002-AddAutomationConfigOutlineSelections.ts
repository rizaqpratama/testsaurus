import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAutomationConfigOutlineSelections1761200000002 implements MigrationInterface {
  name = 'AddAutomationConfigOutlineSelections1761200000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      ADD COLUMN "outlineSelections" jsonb NOT NULL DEFAULT '[]'::jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_automation_configs"
      DROP COLUMN IF EXISTS "outlineSelections"
    `);
  }
}
