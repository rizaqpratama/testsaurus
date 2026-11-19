import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestCaseTags1760900000001 implements MigrationInterface {
  name = 'CreateTestCaseTags1760900000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_case_tags" (
        "testCaseId" integer NOT NULL,
        "tagId" integer NOT NULL,
        CONSTRAINT "PK_test_case_tags" PRIMARY KEY ("testCaseId", "tagId")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_case_tags_testCaseId"
      ON "test_case_tags" ("testCaseId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_case_tags_tagId"
      ON "test_case_tags" ("tagId")
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_test_case_tags_testCaseId_test_cases_id'
        ) THEN
          ALTER TABLE "test_case_tags"
          ADD CONSTRAINT "FK_test_case_tags_testCaseId_test_cases_id"
          FOREIGN KEY ("testCaseId")
          REFERENCES "test_cases"("id")
          ON DELETE CASCADE
          ON UPDATE CASCADE;
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_test_case_tags_tagId_tags_id'
        ) THEN
          ALTER TABLE "test_case_tags"
          ADD CONSTRAINT "FK_test_case_tags_tagId_tags_id"
          FOREIGN KEY ("tagId")
          REFERENCES "tags"("id")
          ON DELETE CASCADE
          ON UPDATE CASCADE;
        END IF;
      END $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_case_tags"
      DROP CONSTRAINT IF EXISTS "FK_test_case_tags_tagId_tags_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "test_case_tags"
      DROP CONSTRAINT IF EXISTS "FK_test_case_tags_testCaseId_test_cases_id"
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_case_tags_tagId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_case_tags_testCaseId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_case_tags"`);
  }
}
