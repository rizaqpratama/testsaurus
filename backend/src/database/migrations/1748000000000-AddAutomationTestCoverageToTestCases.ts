import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAutomationTestCoverageToTestCases1748000000000 implements MigrationInterface {
  name = 'AddAutomationTestCoverageToTestCases1748000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_cases" ADD COLUMN IF NOT EXISTS "automationTestCoverage" varchar NOT NULL DEFAULT 'manual'`,
    );

    await queryRunner.query(`
      UPDATE "test_cases" tc
      SET "automationTestCoverage" =
        CASE lower(trim(coalesce(m.value, '')))
          WHEN 'manual' THEN 'manual'
          WHEN 'auto' THEN 'auto'
          WHEN 'modified' THEN 'modified'
          WHEN 'skipped' THEN 'skipped'
          WHEN '' THEN 'manual'
          ELSE 'other'
        END
      FROM "test_case_metadata" m
      WHERE m."testCaseId" = tc.id
        AND m.key = 'cucumber_tag_coverage'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "test_cases" DROP COLUMN IF EXISTS "automationTestCoverage"`,
    );
  }
}
