import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGithubFieldsToTestSuites1749100000000 implements MigrationInterface {
  name = 'AddGithubFieldsToTestSuites1749100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubInstallationId" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubRepoUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubRepoOwner" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubRepoName" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "defaultBranch" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "workflowFile" character varying`);

    await queryRunner.query(`UPDATE "test_suites" SET "defaultBranch" = 'main' WHERE "defaultBranch" IS NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "workflowFile"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "defaultBranch"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubRepoName"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubRepoOwner"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubRepoUrl"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubInstallationId"`);
  }
}
