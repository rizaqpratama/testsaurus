import { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveProjectRepairPause1791830000000 implements MigrationInterface {
  name = 'RemoveProjectRepairPause1791830000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE automation_repair_settings DROP COLUMN enabled`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE automation_repair_settings ADD COLUMN enabled boolean NOT NULL DEFAULT true`);
  }
}
