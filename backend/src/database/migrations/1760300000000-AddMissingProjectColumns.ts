import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMissingProjectColumns1760300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "projects"
      ADD COLUMN IF NOT EXISTS "color" character varying NOT NULL DEFAULT '#6366f1',
      ADD COLUMN IF NOT EXISTS "tcPrefix" character varying(10),
      ADD COLUMN IF NOT EXISTS "nextRefNumber" integer NOT NULL DEFAULT 0
    `);

    // Add slug as nullable first, populate from name, then enforce unique+not null
    await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "slug" character varying`);
    await queryRunner.query(`
      UPDATE "projects"
      SET "slug" = lower(regexp_replace(trim("name"), '[^a-zA-Z0-9]+', '-', 'g'))
      WHERE "slug" IS NULL
    `);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "slug" SET NOT NULL`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_projects_slug" ON "projects" ("slug")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_projects_tcPrefix" ON "projects" ("tcPrefix") WHERE "tcPrefix" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_projects_tcPrefix"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_projects_slug"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "slug"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "color"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "tcPrefix"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "nextRefNumber"`);
  }
}
