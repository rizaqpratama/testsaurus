import { MigrationInterface, QueryRunner } from 'typeorm';

export class RecordAutomationRepairAttempts1791840000000 implements MigrationInterface {
  name = 'RecordAutomationRepairAttempts1791840000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "automation_repair_attempts" (
        "id" SERIAL PRIMARY KEY,
        "jobId" integer NOT NULL REFERENCES "automation_repair_jobs"("id") ON DELETE CASCADE,
        "attemptNumber" integer NOT NULL,
        "workerId" varchar(255),
        "startedAt" timestamp,
        "finishedAt" timestamp,
        "status" varchar(32) NOT NULL,
        "phase" varchar(32) NOT NULL,
        "sourceCommit" varchar(200),
        "runtimeMetadata" jsonb,
        "sessionId" varchar(200),
        "diagnosis" text,
        "patchDiff" text,
        "result" jsonb
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_automation_repair_attempt_job_number"
      ON "automation_repair_attempts" ("jobId", "attemptNumber")
    `);
    // Existing jobs have no per-attempt history. Use only fields already stored
    // on the job; runtime/session metadata remain unknown and therefore null.
    await queryRunner.query(`
      INSERT INTO "automation_repair_attempts" (
        "jobId", "attemptNumber", "workerId", "startedAt", "finishedAt",
        "status", "phase", "sourceCommit", "diagnosis", "patchDiff", "result"
      )
      SELECT
        "id",
        "attemptCount",
        "workerId",
        (SELECT MAX(event."createdAt") FROM "automation_repair_job_events" event
         WHERE event."jobId" = "automation_repair_jobs"."id" AND event."message" = 'Repair worker claimed the job'),
        "finishedAt",
        "status",
        "phase",
        "sourceCommit",
        "diagnosis",
        "patchDiff",
        "result"
      FROM "automation_repair_jobs"
      WHERE "attemptCount" > 0
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_automation_repair_attempt_job_number"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_attempts"`);
  }
}
