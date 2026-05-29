import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSnapshotStepsListToTestRunItems1750600000000 implements MigrationInterface {
  name = 'AddSnapshotStepsListToTestRunItems1750600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "snapshotStepsList" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "snapshotStepsList"`,
    );
  }
}
