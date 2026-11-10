import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBambooTokenToUsers1760000000000 implements MigrationInterface {
  name = 'AddBambooTokenToUsers1760000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bambooToken" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "bambooToken"`);
  }
}
