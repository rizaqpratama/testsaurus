import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropGithubInstallationIdFromProjects1760600000001 implements MigrationInterface {
  name = 'DropGithubInstallationIdFromProjects1760600000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "githubInstallationId"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "githubInstallationId" character varying`);
  }
}
