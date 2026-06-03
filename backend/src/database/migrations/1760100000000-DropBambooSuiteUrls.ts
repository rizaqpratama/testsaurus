import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropBambooSuiteUrls1760100000000 implements MigrationInterface {
  name = 'DropBambooSuiteUrls1760100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suite_bamboo_plans" DROP COLUMN IF EXISTS "planUrl"`);
    await queryRunner.query(`ALTER TABLE "test_suite_bamboo_plans" DROP COLUMN IF EXISTS "buildUrl"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suite_bamboo_plans" ADD COLUMN IF NOT EXISTS "planUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suite_bamboo_plans" ADD COLUMN IF NOT EXISTS "buildUrl" character varying`);
  }
}
