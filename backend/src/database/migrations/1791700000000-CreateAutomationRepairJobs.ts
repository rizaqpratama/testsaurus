import { MigrationInterface, QueryRunner } from 'typeorm';

/** First deployment of the repair feature; unpublished intermediate migrations are consolidated here. */
export class CreateAutomationRepairJobs1791700000000 implements MigrationInterface {
  name = 'CreateAutomationRepairJobs1791700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN "repairAgentEnabled" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "test_run_executions" ADD COLUMN "repairReportsReadyAt" timestamp`);
    // Existing dev builds can already have reports, even though no repair jobs exist yet.
    await queryRunner.query(`UPDATE "test_run_executions" execution SET "repairReportsReadyAt" = ready.at
      FROM (SELECT "testRunExecutionId", MAX("createdAt") AS at FROM "test_run_ingests" GROUP BY "testRunExecutionId") ready
      WHERE execution.id = ready."testRunExecutionId" AND execution.status IN ('failed', 'completed')`);
    await queryRunner.query(`
      CREATE TABLE "automation_repair_jobs" (
        "id" SERIAL PRIMARY KEY,
        "projectId" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
        "testRunId" integer NOT NULL REFERENCES "test_runs"("id") ON DELETE CASCADE,
        "executionId" integer NOT NULL REFERENCES "test_run_executions"("id") ON DELETE CASCADE,
        "protocolVersion" integer NOT NULL DEFAULT 1,
        "archivedToJobId" integer REFERENCES "automation_repair_jobs"("id"),
        "trigger" varchar(16) NOT NULL DEFAULT 'manual',
        "buildState" jsonb,
        "createdByUserId" integer NOT NULL,
        "dedupeKey" varchar(255) NOT NULL,
        "repositoryOwner" varchar(255) NOT NULL,
        "repositoryName" varchar(255) NOT NULL,
        "sourceCommit" varchar(200),
        "sourceMode" varchar(32) NOT NULL DEFAULT 'execution_commit',
        "executionCommit" varchar(200),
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
        "recoveryCount" integer NOT NULL DEFAULT 0,
        "publicationStatus" varchar(32) NOT NULL DEFAULT 'off',
        "publicationRequestedAt" timestamp,
        "publicationError" text,
        "pullRequestUrl" text,
        "publicationCommit" varchar(200),
        "publicationLeaseToken" varchar(64),
        "publicationLeaseExpiresAt" timestamp,
        "diagnosis" text,
        "patchDiff" text,
        "triage" jsonb,
        "result" jsonb,
        "errorMessage" text,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        "finishedAt" timestamp
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_automation_repair_status_created" ON "automation_repair_jobs" ("status", "createdAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_automation_repair_run_execution_created" ON "automation_repair_jobs" ("projectId", "testRunId", "executionId", "createdAt")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_automation_repair_dedupe" ON "automation_repair_jobs" ("dedupeKey")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_repair_execution" ON "automation_repair_jobs" ("executionId") WHERE "archivedToJobId" IS NULL`);
    await queryRunner.query(`CREATE INDEX "IDX_automation_repair_publication" ON "automation_repair_jobs" ("publicationStatus", "createdAt")`);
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
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_automation_repair_attempt_job_number" ON "automation_repair_attempts" ("jobId", "attemptNumber")`);
    await queryRunner.query(`
      CREATE TABLE "automation_repair_settings" (
        "projectId" integer PRIMARY KEY REFERENCES "projects"("id") ON DELETE CASCADE,
        "baseBranch" varchar(255) NOT NULL DEFAULT '',
        "sourceMode" varchar(32) NOT NULL DEFAULT 'latest_branch',
        "queueMode" varchar(16) NOT NULL DEFAULT 'manual',
        "dailyTime" varchar(5) NOT NULL DEFAULT '02:00',
        "timeZone" varchar(100) NOT NULL DEFAULT 'UTC',
        "scheduledByUserId" integer,
        "nextScheduledAt" timestamp,
        "lastScheduledAt" timestamp,
        "scheduleError" text,
        "updatedAt" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "automation_repair_workers" (
        "workerId" varchar(255) PRIMARY KEY,
        "repository" varchar(255) NOT NULL,
        "lastSeenAt" timestamp NOT NULL,
        "allowedRepositories" jsonb
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_workers"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_settings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_attempts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_job_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repair_jobs"`);
    await queryRunner.query(`ALTER TABLE "test_run_executions" DROP COLUMN "repairReportsReadyAt"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN "repairAgentEnabled"`);
  }
}
