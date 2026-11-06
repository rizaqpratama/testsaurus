import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGithubDispatchAttempt1793300000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_run_executions ADD COLUMN IF NOT EXISTS "githubDispatchAttempt" text`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE test_run_executions DROP COLUMN IF EXISTS "githubDispatchAttempt"`);
  }
}
