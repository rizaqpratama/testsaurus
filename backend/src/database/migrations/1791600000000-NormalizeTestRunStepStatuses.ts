import { MigrationInterface, QueryRunner } from 'typeorm';

export class NormalizeTestRunStepStatuses1791600000000 implements MigrationInterface {
  name = 'NormalizeTestRunStepStatuses1791600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        legacy RECORD;
        normalized jsonb;
      BEGIN
        FOR legacy IN
          SELECT id, "stepStatuses" AS value
          FROM "test_run_items"
          WHERE jsonb_typeof("stepStatuses") = 'string'
        LOOP
          BEGIN
            normalized := (legacy.value #>> '{}')::jsonb;
          EXCEPTION
            WHEN invalid_text_representation OR untranslatable_character OR numeric_value_out_of_range THEN
              -- Preserve values that cannot be represented as jsonb. Other
              -- database errors must still fail the migration.
              RAISE WARNING 'Skipping stepStatuses normalization for test run item %: string cannot be decoded as jsonb (%)', legacy.id, SQLSTATE;
              CONTINUE;
          END;

          IF jsonb_typeof(normalized) IS DISTINCT FROM 'array' THEN
            RAISE WARNING 'Skipping stepStatuses normalization for test run item %: value is not a JSON array', legacy.id;
            CONTINUE;
          END IF;

          -- Do not overwrite results changed since the cursor selected them.
          UPDATE "test_run_items"
          SET "stepStatuses" = normalized
          WHERE id = legacy.id AND "stepStatuses" = legacy.value;
        END LOOP;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // The older frontend expects JSON-encoded strings, including for rows
    // created after up(). Restore reader compatibility without changing the
    // array contents; this does not restore each row's original representation.
    await queryRunner.query(`
      UPDATE "test_run_items"
      SET "stepStatuses" = to_jsonb("stepStatuses"::text)
      WHERE jsonb_typeof("stepStatuses") = 'array'
    `);
  }
}
