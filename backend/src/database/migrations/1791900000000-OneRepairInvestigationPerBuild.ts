import { MigrationInterface, QueryRunner } from 'typeorm';

export class OneRepairInvestigationPerBuild1791900000000 implements MigrationInterface {
  name = 'OneRepairInvestigationPerBuild1791900000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('LOCK TABLE automation_repair_jobs IN SHARE ROW EXCLUSIVE MODE');
    await runner.query(`ALTER TABLE automation_repair_jobs
      ADD COLUMN "protocolVersion" integer NOT NULL DEFAULT 1,
      ADD COLUMN "archivedToJobId" integer REFERENCES automation_repair_jobs(id),
      ADD COLUMN trigger varchar(16) NOT NULL DEFAULT 'manual',
      ADD COLUMN "buildState" jsonb`);
    await runner.query(`ALTER TABLE test_run_executions ADD COLUMN "repairReportsReadyAt" timestamp`);
    await runner.query(`UPDATE test_run_executions execution SET "repairReportsReadyAt" = ready.at
      FROM (SELECT "testRunExecutionId", MAX("createdAt") AS at FROM test_run_ingests GROUP BY "testRunExecutionId") ready
      WHERE execution.id = ready."testRunExecutionId" AND execution.status IN ('failed','completed')`);
    await runner.query(`WITH ranked AS (
      SELECT id, FIRST_VALUE(id) OVER (PARTITION BY "executionId" ORDER BY
        CASE WHEN "pullRequestUrl" IS NOT NULL THEN 0 WHEN status = 'patch_ready' THEN 1 WHEN triage IS NOT NULL THEN 2 ELSE 3 END, id) AS canonical
      FROM automation_repair_jobs)
      UPDATE automation_repair_jobs job SET "archivedToJobId" = ranked.canonical
      FROM ranked WHERE job.id = ranked.id AND ranked.id <> ranked.canonical`);
    await runner.query(`UPDATE automation_repair_jobs SET
      "leaseToken" = NULL, "leaseExpiresAt" = NULL,
      "publicationLeaseToken" = NULL, "publicationLeaseExpiresAt" = NULL,
      "publicationStatus" = CASE WHEN "publicationStatus" = 'published' THEN 'published' ELSE 'off' END,
      status = CASE WHEN status IN ('queued','running') THEN 'cancelled' ELSE status END,
      phase = CASE WHEN status IN ('queued','running') THEN 'finished' ELSE phase END,
      "statusMessage" = CASE WHEN status IN ('queued','running') THEN 'Historical work stopped during build-level migration. Use a new build for a fresh investigation.' ELSE "statusMessage" END
      WHERE "archivedToJobId" IS NOT NULL OR status IN ('queued','running')`);
    await runner.query(`UPDATE automation_repair_attempts attempt SET status = 'cancelled', phase = 'finished', "finishedAt" = NOW()
      FROM automation_repair_jobs job WHERE job.id = attempt."jobId" AND job.status = 'cancelled' AND attempt.status = 'running'`);
    await runner.query(`CREATE UNIQUE INDEX "UQ_repair_execution" ON automation_repair_jobs ("executionId") WHERE "archivedToJobId" IS NULL`);
    await runner.query(`UPDATE automation_repair_settings SET "queueMode" = 'manual', "nextScheduledAt" = NULL`);
    // Retain the old reservation table until rollback is no longer needed. It is
    // no longer consulted for eligibility; the unique build index owns that rule.
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX "UQ_repair_execution"');
    await runner.query(`ALTER TABLE automation_repair_jobs DROP COLUMN "buildState", DROP COLUMN trigger, DROP COLUMN "archivedToJobId", DROP COLUMN "protocolVersion"`);
    await runner.query('ALTER TABLE test_run_executions DROP COLUMN "repairReportsReadyAt"');
  }
}
