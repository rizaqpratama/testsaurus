import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTestCaseDescription1760900000004 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_cases"
      ADD COLUMN IF NOT EXISTS "description" text
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_cases" DROP COLUMN IF EXISTS "description"`);
  }
}
