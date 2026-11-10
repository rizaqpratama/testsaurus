import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGithubActorUserIdToTestRuns1760600000002 implements MigrationInterface {
  name = 'AddGithubActorUserIdToTestRuns1760600000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "githubActorUserId" integer`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "githubActorUserId"`);
  }
}
