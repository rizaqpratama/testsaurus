import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAutomationRepairJobs1791700000000 implements MigrationInterface {
  name = 'CreateAutomationRepairJobs1791700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "automation_repair_jobs" (
        "id" SERIAL PRIMARY KEY,
        "projectId" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
        "testRunId" integer NOT NULL REFERENCES "test_runs"("id") ON DELETE CASCADE,
        "executionId" integer NOT NULL REFERENCES "test_run_executions"("id") ON DELETE CASCADE,
        "createdByUserId" integer NOT NULL,
        "dedupeKey" varchar(255) NOT NULL,
        "repositoryOwner" varchar(255) NOT NULL,
        "repositoryName" varchar(255) NOT NULL,
        "sourceCommit" varchar(200) NOT NULL,
        "sourceBranch" varchar(255),
        "workflowFile" varchar(500),
        "jobPlanYaml" text,
        "failures" jsonb NOT NULL,
        "status" varchar(32) NOT NULL DEFAULT 'queued',
        "phase" varchar(32) NOT NULL DEFAULT 'queued',
        "statusMessage" text,
        "workerId" varchar(255),
        "leaseToken" varchar(64),
        "leaseExpiresAt" timestamp,
        "heartbeatAt" timestamp,
        "attemptCount" integer NOT NULL DEFAULT 0,
        "diagnosis" text,
        "patchDiff" text,
        "result" jsonb,
        "errorMessage" text,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        "finishedAt" timestamp
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_automation_repair_status_created" ON "automation_repair_jobs" ("status", "createdAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_automation_repair_run_execution_created" ON "automation_repair_jobs" ("projectId", "testRunId", "executionId", "createdAt")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_automation_repair_active_dedupe" ON "automation_repair_jobs" ("dedupeKey") WHERE "status" IN ('queued', 'running')`);
    await queryRunner.query(`
      CREATE TABLE "automation_repair_job_events" (
        "id" SERIAL PRIMARY KEY,
        "jobId" integer NOT NULL REFERENCES "automation_repair_jobs"("id") ON DELETE CASCADE,
        "phase" varchar(32) NOT NULL,
        "message" text NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_automation_repair_event_job_created" ON "automation_repair_job_events" ("jobId", "createdAt")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_job_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_jobs"`);
  }
}
