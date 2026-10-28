import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDriftedRefsToTestRunIngests1791700000001 implements MigrationInterface {
  name = 'AddDriftedRefsToTestRunIngests1791700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_ingests" ADD COLUMN IF NOT EXISTS "driftedRefs" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_ingests" DROP COLUMN IF EXISTS "driftedRefs"`);
  }
}
