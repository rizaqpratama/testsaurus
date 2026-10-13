import { MigrationInterface, QueryRunner } from 'typeorm';

export class DeduplicateRepairJobs1791850000000 implements MigrationInterface {
  name = 'DeduplicateRepairJobs1791850000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_automation_repair_active_dedupe"`);

    // Keep the newest job for each key as the canonical record. Older records
    // remain available for history, but receive an id-specific key before the
    // all-status unique index is created.
    await queryRunner.query(`
      WITH ranked AS (
        SELECT "id", "dedupeKey",
          ROW_NUMBER() OVER (
            PARTITION BY "dedupeKey"
            ORDER BY "createdAt" DESC, "id" DESC
          ) AS "rank"
        FROM "automation_repair_jobs"
      )
      UPDATE "automation_repair_jobs" AS job
      SET "dedupeKey" = ranked."dedupeKey" || ':legacy:' || ranked."id"
      FROM ranked
      WHERE job."id" = ranked."id"
        AND ranked."rank" > 1
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_automation_repair_dedupe"
      ON "automation_repair_jobs" ("dedupeKey")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_automation_repair_dedupe"`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_automation_repair_active_dedupe"
      ON "automation_repair_jobs" ("dedupeKey")
      WHERE "status" IN ('queued', 'running')
    `);
  }
}
