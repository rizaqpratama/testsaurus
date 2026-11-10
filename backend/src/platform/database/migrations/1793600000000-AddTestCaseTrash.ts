import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Recoverable test case deletion (#214).
 *
 * - `test_cases` gains soft-delete columns; trashed rows keep their refId.
 * - `test_run_items.testCaseId` stops cascading: purging a source case must not
 *   erase execution history, so the link is nullable and SET NULL.
 * - `test_case_trash_removals` records what a trash operation removed from
 *   future execution scope, so a restore can offer to put it back.
 */
export class AddTestCaseTrash1793600000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE test_cases
      ADD COLUMN "deletedAt" timestamptz NULL,
      ADD COLUMN "deletedById" integer NULL,
      ADD COLUMN "deletedFolderPath" text NULL,
      ADD COLUMN "trashBatchId" uuid NULL`);
    await runner.query('CREATE INDEX "IDX_test_cases_project_deletedAt" ON test_cases ("projectId", "deletedAt")');
    await runner.query('CREATE INDEX "IDX_test_cases_trashBatchId" ON test_cases ("trashBatchId") WHERE "trashBatchId" IS NOT NULL');

    await runner.query(`DO $$
    DECLARE fk text;
    BEGIN
      FOR fk IN
        SELECT con.conname FROM pg_constraint con
        JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
        WHERE con.conrelid = 'test_cases'::regclass AND con.contype = 'f' AND att.attname = 'folderId'
      LOOP
        EXECUTE format('ALTER TABLE test_cases DROP CONSTRAINT %I', fk);
      END LOOP;
    END $$`);
    await runner.query(`ALTER TABLE test_cases
      ADD CONSTRAINT "FK_test_cases_folder" FOREIGN KEY ("folderId") REFERENCES folders(id) ON DELETE SET NULL`);

    await runner.query(`DO $$
    DECLARE fk text;
    BEGIN
      FOR fk IN
        SELECT con.conname FROM pg_constraint con
        JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
        WHERE con.conrelid = 'test_run_items'::regclass AND con.contype = 'f' AND att.attname = 'testCaseId'
      LOOP
        EXECUTE format('ALTER TABLE test_run_items DROP CONSTRAINT %I', fk);
      END LOOP;
    END $$`);
    await runner.query('ALTER TABLE test_run_items ALTER COLUMN "testCaseId" DROP NOT NULL');
    await runner.query('ALTER TABLE test_run_items ADD COLUMN "sourceDeletedAt" timestamptz NULL');
    await runner.query(`ALTER TABLE test_run_items
      ADD CONSTRAINT "FK_test_run_items_testCase" FOREIGN KEY ("testCaseId") REFERENCES test_cases(id) ON DELETE SET NULL`);

    await runner.query(`CREATE TABLE test_case_trash_removals (
      id serial PRIMARY KEY,
      "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      "testCaseId" integer NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
      "trashBatchId" uuid NOT NULL,
      kind varchar(32) NOT NULL,
      "testRunId" integer NULL,
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      "createdAt" timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query('CREATE INDEX "IDX_trash_removals_case" ON test_case_trash_removals ("testCaseId")');
    await runner.query('CREATE INDEX "IDX_trash_removals_batch" ON test_case_trash_removals ("trashBatchId")');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE test_case_trash_removals');
    await runner.query('ALTER TABLE test_cases DROP CONSTRAINT "FK_test_cases_folder"');
    await runner.query(`ALTER TABLE test_cases
      ADD CONSTRAINT "FK_test_cases_folder" FOREIGN KEY ("folderId") REFERENCES folders(id) ON DELETE CASCADE`);
    await runner.query('ALTER TABLE test_run_items DROP CONSTRAINT "FK_test_run_items_testCase"');
    await runner.query('ALTER TABLE test_run_items DROP COLUMN "sourceDeletedAt"');
    await runner.query('DELETE FROM test_run_items WHERE "testCaseId" IS NULL');
    await runner.query('ALTER TABLE test_run_items ALTER COLUMN "testCaseId" SET NOT NULL');
    await runner.query(`ALTER TABLE test_run_items
      ADD CONSTRAINT "FK_test_run_items_testCase" FOREIGN KEY ("testCaseId") REFERENCES test_cases(id) ON DELETE CASCADE`);
    await runner.query('DROP INDEX "IDX_test_cases_trashBatchId"');
    await runner.query('DROP INDEX "IDX_test_cases_project_deletedAt"');
    await runner.query(`ALTER TABLE test_cases
      DROP COLUMN "trashBatchId", DROP COLUMN "deletedFolderPath", DROP COLUMN "deletedById", DROP COLUMN "deletedAt"`);
  }
}
