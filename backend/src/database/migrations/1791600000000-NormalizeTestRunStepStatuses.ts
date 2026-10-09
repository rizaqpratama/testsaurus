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
          EXCEPTION WHEN others THEN
            RAISE EXCEPTION 'Cannot normalize stepStatuses for test run item %: string is not valid JSON', legacy.id;
          END;

          IF jsonb_typeof(normalized) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'Cannot normalize stepStatuses for test run item %: value is not a JSON array', legacy.id;
          END IF;

          UPDATE "test_run_items"
          SET "stepStatuses" = normalized
          WHERE id = legacy.id;
        END LOOP;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "test_run_items"
      SET "stepStatuses" = to_jsonb("stepStatuses"::text)
      WHERE jsonb_typeof("stepStatuses") = 'array'
    `);
  }
}
