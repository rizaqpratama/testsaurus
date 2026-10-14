import { MigrationInterface, QueryRunner } from 'typeorm';

export class TriageAutomationRepairs1791860000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE "automation_repair_jobs" ADD COLUMN "triage" jsonb');
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE "automation_repair_jobs" DROP COLUMN "triage"');
  }
}
