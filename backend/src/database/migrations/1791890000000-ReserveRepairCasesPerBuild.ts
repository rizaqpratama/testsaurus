import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReserveRepairCasesPerBuild1791890000000 implements MigrationInterface {
  name = 'ReserveRepairCasesPerBuild1791890000000';

  async up(runner: QueryRunner): Promise<void> {
    // Serialize the backfill with queue/claim/completion writes during deployment.
    await runner.query('LOCK TABLE automation_repair_jobs IN SHARE ROW EXCLUSIVE MODE');
    await runner.query(`CREATE TABLE automation_repair_case_reservations (
      "executionId" integer NOT NULL REFERENCES test_run_executions(id) ON DELETE CASCADE,
      "itemId" integer NOT NULL,
      "jobId" integer NOT NULL REFERENCES automation_repair_jobs(id) ON DELETE CASCADE,
      PRIMARY KEY ("executionId", "itemId")
    )`);
    await runner.query('CREATE INDEX "IDX_repair_case_reservation_job" ON automation_repair_case_reservations ("jobId")');
    await runner.query(`
      INSERT INTO automation_repair_case_reservations ("executionId", "itemId", "jobId")
      SELECT DISTINCT ON (job."executionId", (failure->>'itemId')::integer)
        job."executionId", (failure->>'itemId')::integer, job.id
      FROM automation_repair_jobs job
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(job.failures) = 'array' THEN job.failures ELSE '[]'::jsonb END
      ) failure
      WHERE CASE WHEN failure->>'itemId' ~ '^[1-9][0-9]{0,9}$'
        THEN (failure->>'itemId')::bigint <= 2147483647 ELSE false END
      ORDER BY job."executionId", (failure->>'itemId')::integer,
        CASE WHEN job."pullRequestUrl" IS NOT NULL THEN 0
          WHEN job.status = 'patch_ready' THEN 1
          WHEN job.triage IS NOT NULL THEN 2
          WHEN job.status = 'running' THEN 3
          WHEN job.status = 'queued' THEN 4 ELSE 5 END,
        job.id
    `);
    // Keep legacy scopes intact. A partially overlapping active job must stop as
    // a whole; silently removing a case would alter the evidence a worker sees.
    await runner.query(`UPDATE automation_repair_jobs job SET
      status = 'cancelled', phase = 'finished', "finishedAt" = NOW(),
      "statusMessage" = 'Stopped: a case in this build already belongs to another investigation.',
      "leaseToken" = NULL, "leaseExpiresAt" = NULL
      WHERE job.status IN ('queued', 'running') AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(job.failures) failure
        JOIN automation_repair_case_reservations reservation
          ON reservation."executionId" = job."executionId"
          AND reservation."itemId"::text = failure->>'itemId'
        WHERE reservation."jobId" <> job.id
      )`);
    await runner.query(`UPDATE automation_repair_attempts attempt SET
      status = 'cancelled', phase = 'finished', "finishedAt" = NOW(),
      diagnosis = 'Stopped during once-per-build migration: overlapping investigation.'
      FROM automation_repair_jobs job
      WHERE attempt."jobId" = job.id AND attempt.status = 'running'
        AND job.status = 'cancelled'
        AND job."statusMessage" = 'Stopped: a case in this build already belongs to another investigation.'`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE automation_repair_case_reservations');
  }
}
