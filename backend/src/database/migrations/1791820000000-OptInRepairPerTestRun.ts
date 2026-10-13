import { MigrationInterface, QueryRunner } from 'typeorm';

export class OptInRepairPerTestRun1791820000000 implements MigrationInterface {
  name = 'OptInRepairPerTestRun1791820000000';
  async up(q: QueryRunner): Promise<void> {
    // Existing and newly created runs require explicit consent. Retain repair history.
    await q.query(`ALTER TABLE test_runs ADD COLUMN "repairAgentEnabled" boolean NOT NULL DEFAULT false`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_runs DROP COLUMN IF EXISTS "repairAgentEnabled"`);
  }
}
