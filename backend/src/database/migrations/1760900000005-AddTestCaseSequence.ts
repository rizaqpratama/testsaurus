import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Manual ordering for test cases within a folder.
 *
 * Lists used to fall back to `updatedAt DESC` (editing a case jumped it to the
 * top). `sequence` gives each case a stable per-folder position that drag-and-
 * drop rewrites. The backfill numbers existing cases by creation order, so the
 * first manual order users see is the order they made the cases in.
 *
 * No unique constraint on (folderId, sequence): the read side always tiebreaks
 * with `id ASC`, so transient duplicates are harmless and reorders don't need
 * the clear-then-reassign dance `syncRefIds` does for refIds.
 */
export class AddTestCaseSequence1760900000005 implements MigrationInterface {
  name = 'AddTestCaseSequence1760900000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_cases"
      ADD COLUMN IF NOT EXISTS "sequence" integer NOT NULL DEFAULT 0
    `);

    // Partition includes folderId NULL (embedded / project-root cases) — they
    // get their own numbering rather than all sharing 0.
    await queryRunner.query(`
      WITH ranked AS (
        SELECT
          "id",
          ROW_NUMBER() OVER (PARTITION BY "folderId" ORDER BY "createdAt" ASC, "id" ASC) AS rn
        FROM "test_cases"
      )
      UPDATE "test_cases" tc
      SET "sequence" = ranked.rn
      FROM ranked
      WHERE tc."id" = ranked."id"
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_cases_folderId_sequence"
      ON "test_cases" ("folderId", "sequence")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_cases_folderId_sequence"`);
    await queryRunner.query(`
      ALTER TABLE "test_cases"
      DROP COLUMN IF EXISTS "sequence"
    `);
  }
}
