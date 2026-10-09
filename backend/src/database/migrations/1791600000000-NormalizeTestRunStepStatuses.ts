import { MigrationInterface, QueryRunner } from 'typeorm';

export class NormalizeTestRunStepStatuses1791600000000 implements MigrationInterface {
  name = 'NormalizeTestRunStepStatuses1791600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        column_type regtype;
        legacy RECORD;
        normalized jsonb;
      BEGIN
        SELECT atttypid::regtype INTO column_type
        FROM pg_attribute
        WHERE attrelid = '"test_run_items"'::regclass
          AND attname = 'stepStatuses' AND NOT attisdropped;

        IF column_type = 'text'::regtype THEN
          -- Older deployments used a text column. Wrapping its contents first
          -- preserves SQL NULL and undecodable evidence; the loop below only
          -- promotes valid encoded arrays to reported step outcomes.
          ALTER TABLE "test_run_items"
            ALTER COLUMN "stepStatuses" TYPE jsonb
            USING to_jsonb("stepStatuses");
        ELSIF column_type IS DISTINCT FROM 'jsonb'::regtype THEN
          RAISE EXCEPTION 'Unsupported test_run_items.stepStatuses column type: %', column_type;
        END IF;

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
    // The older entity and frontend expect text containing JSON. Restore that
    // schema as well as reader compatibility, including for new arrays. Other
    // JSONB values retain their contents, not necessarily their original shape.
    await queryRunner.query(`
      DO $$
      DECLARE
        column_type regtype;
      BEGIN
        SELECT atttypid::regtype INTO column_type
        FROM pg_attribute
        WHERE attrelid = '"test_run_items"'::regclass
          AND attname = 'stepStatuses' AND NOT attisdropped;

        IF column_type = 'jsonb'::regtype THEN
          ALTER TABLE "test_run_items"
            ALTER COLUMN "stepStatuses" TYPE text
            USING CASE
              WHEN jsonb_typeof("stepStatuses") = 'string' THEN "stepStatuses" #>> '{}'
              ELSE "stepStatuses"::text
            END;
        ELSIF column_type IS DISTINCT FROM 'text'::regtype THEN
          RAISE EXCEPTION 'Unsupported test_run_items.stepStatuses column type: %', column_type;
        END IF;
      END $$;
    `);
  }
}
