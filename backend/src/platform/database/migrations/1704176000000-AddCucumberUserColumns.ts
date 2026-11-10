import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCucumberUserColumns1704176000000 implements MigrationInterface {
  name = 'AddCucumberUserColumns1704176000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "cucumberClientId" character varying`);
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "cucumberUid" character varying`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "cucumberClientId"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "cucumberUid"`);
  }
}
