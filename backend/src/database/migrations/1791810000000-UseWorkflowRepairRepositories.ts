import { MigrationInterface, QueryRunner } from 'typeorm';

export class UseWorkflowRepairRepositories1791810000000 implements MigrationInterface {
  name = 'UseWorkflowRepairRepositories1791810000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE automation_repair_settings ALTER COLUMN "baseBranch" SET DEFAULT ''`);
    await q.query(`ALTER TABLE automation_repair_workers ADD COLUMN "allowedRepositories" jsonb`);
    // Older workers advertised a single repository. Null means all workflow repositories.
    await q.query(`UPDATE automation_repair_workers SET "allowedRepositories"=jsonb_build_array(repository)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE automation_repair_workers DROP COLUMN "allowedRepositories"`);
    await q.query(`ALTER TABLE automation_repair_settings ALTER COLUMN "baseBranch" SET DEFAULT 'master'`);
  }
}
