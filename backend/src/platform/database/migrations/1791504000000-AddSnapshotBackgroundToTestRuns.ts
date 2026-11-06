import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSnapshotBackgroundToTestRuns1791504000000 implements MigrationInterface {
  name = 'AddSnapshotBackgroundToTestRuns1791504000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "test_run_snapshots" ADD "snapshotBackground" text');
    await queryRunner.query('ALTER TABLE "test_run_items" ADD "snapshotBackground" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "test_run_items" DROP COLUMN "snapshotBackground"');
    await queryRunner.query('ALTER TABLE "test_run_snapshots" DROP COLUMN "snapshotBackground"');
  }
}
