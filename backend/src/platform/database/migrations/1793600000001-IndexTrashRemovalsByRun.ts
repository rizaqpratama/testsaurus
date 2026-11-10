import { MigrationInterface, QueryRunner } from 'typeorm';

/** Run settings load unreviewed scope removals by run on every configuration read. */
export class IndexTrashRemovalsByRun1793600000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('CREATE INDEX "IDX_trash_removals_run" ON test_case_trash_removals ("testRunId") WHERE "testRunId" IS NOT NULL');
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX "IDX_trash_removals_run"');
  }
}
