import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestSuites1747000000000 implements MigrationInterface {
  name = 'CreateTestSuites1747000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Create test_suites table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_suites" (
        "id" SERIAL NOT NULL,
        "name" character varying NOT NULL,
        "description" text,
        "projectId" integer NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "isDefault" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_suites_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_suites_projectId"
      ON "test_suites" ("projectId")
    `);

    // 2. Add testSuiteId to folders (nullable first for migration)
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "testSuiteId" integer
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_testSuiteId"
      ON "folders" ("testSuiteId")
    `);

    // 3. Create default test suites for each project and link root folders
    const projects = await queryRunner.query(`
      SELECT DISTINCT "projectId" FROM "folders"
    `);

    for (const project of projects) {
      const projectId = project.projectId;

      const result = await queryRunner.query(`
        INSERT INTO "test_suites" ("name", "description", "projectId", "position", "isDefault")
        VALUES ('Default TestSuite', 'Default test suite for existing test cases', ${projectId}, 0, true)
        RETURNING "id"
      `);

      const testSuiteId = result[0].id;

      await queryRunner.query(`
        UPDATE "folders"
        SET "testSuiteId" = ${testSuiteId}
        WHERE "projectId" = ${projectId}
      `);
    }

    // 4. Make testSuiteId NOT NULL after backfill
    await queryRunner.query(`
      ALTER TABLE "folders"
      ALTER COLUMN "testSuiteId" SET NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "folders"
      DROP COLUMN IF EXISTS "testSuiteId"
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_folders_testSuiteId"
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_suites_projectId"
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "test_suites"
    `);
  }
}
