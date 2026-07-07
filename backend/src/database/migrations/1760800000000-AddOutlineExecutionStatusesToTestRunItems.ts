import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutlineExecutionStatusesToTestRunItems1760800000000 implements MigrationInterface {
  name = 'AddOutlineExecutionStatusesToTestRunItems1760800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "outlineExecutionStatuses" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_run_items" DROP COLUMN IF EXISTS "outlineExecutionStatuses"`,
    );
  }
}