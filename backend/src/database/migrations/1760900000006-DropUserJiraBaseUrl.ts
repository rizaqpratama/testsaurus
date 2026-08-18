import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropUserJiraBaseUrl1760900000006 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      DROP COLUMN IF EXISTS "jiraBaseUrl"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "jiraBaseUrl" character varying`);
  }
}
