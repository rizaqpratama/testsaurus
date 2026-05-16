import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUnmatchedTitlesToTestRunIngests1750200000000 implements MigrationInterface {
  name = 'AddUnmatchedTitlesToTestRunIngests1750200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_ingests" ADD COLUMN IF NOT EXISTS "unmatchedTitles" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_ingests" DROP COLUMN IF EXISTS "unmatchedTitles"`);
  }
}
