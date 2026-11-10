import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MoveGithubToProjectAndWorkflow1760500000000 implements MigrationInterface {
  name = 'MoveGithubToProjectAndWorkflow1760500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add github connection fields to projects
    await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "githubInstallationId" character varying`);
    await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "githubRepoOwner" character varying`);

    // Add per-repo fields to test_suite_workflows
    await queryRunner.query(`ALTER TABLE "test_suite_workflows" ADD COLUMN IF NOT EXISTS "githubRepoName" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suite_workflows" ADD COLUMN IF NOT EXISTS "defaultBranch" character varying DEFAULT 'main'`);

    // Migrate installationId and repoOwner from test_suites → projects (first non-null value per project)
    await queryRunner.query(`
      UPDATE "projects" p
      SET
        "githubInstallationId" = sub."githubInstallationId",
        "githubRepoOwner"      = sub."githubRepoOwner"
      FROM (
        SELECT DISTINCT ON ("projectId")
          "projectId",
          "githubInstallationId",
          "githubRepoOwner"
        FROM "test_suites"
        WHERE "githubInstallationId" IS NOT NULL
        ORDER BY "projectId", id ASC
      ) sub
      WHERE p.id = sub."projectId"
    `);

    // Drop github fields from test_suites
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubInstallationId"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubRepoUrl"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubRepoOwner"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "githubRepoName"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "defaultBranch"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "workflowFile"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubInstallationId" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubRepoUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubRepoOwner" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "githubRepoName" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "defaultBranch" character varying DEFAULT 'main'`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "workflowFile" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suite_workflows" DROP COLUMN IF EXISTS "defaultBranch"`);
    await queryRunner.query(`ALTER TABLE "test_suite_workflows" DROP COLUMN IF EXISTS "githubRepoName"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "githubRepoOwner"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "githubInstallationId"`);
  }
}
