import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGithubTokenToUsers1760600000000 implements MigrationInterface {
  name = 'AddGithubTokenToUsers1760600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "githubToken" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "githubToken"`);
  }
}
