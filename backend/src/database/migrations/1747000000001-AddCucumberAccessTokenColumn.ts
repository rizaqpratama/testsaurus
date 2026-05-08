import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCucumberAccessTokenColumn1747000000001 implements MigrationInterface {
  name = 'AddCucumberAccessTokenColumn1747000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "cucumberAccessToken" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN IF EXISTS "cucumberAccessToken"`,
    );
  }
}
