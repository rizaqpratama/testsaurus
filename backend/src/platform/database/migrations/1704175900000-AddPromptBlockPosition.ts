import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPromptBlockPosition1704175900000 implements MigrationInterface {
  name = 'AddPromptBlockPosition1704175900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "prompt_blocks"
      ADD COLUMN IF NOT EXISTS "position" integer NOT NULL DEFAULT 0
    `);

    await queryRunner.query(`
      WITH ranked AS (
        SELECT
          "id",
          ROW_NUMBER() OVER (PARTITION BY "versionId" ORDER BY "id") - 1 AS rn
        FROM "prompt_blocks"
      )
      UPDATE "prompt_blocks" pb
      SET "position" = ranked.rn
      FROM ranked
      WHERE pb."id" = ranked."id"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "prompt_blocks"
      DROP COLUMN IF EXISTS "position"
    `);
  }
}
