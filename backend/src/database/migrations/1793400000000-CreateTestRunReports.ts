import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestRunReports1793400000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // Earlier native-report migrations created these tables with a different
    // column layout (digest, not sourceDigest). Those migration files are gone,
    // so CREATE TABLE IF NOT EXISTS kept the old tables and the new index failed.
    await q.query(`DROP TABLE IF EXISTS test_run_report_cleanup_tasks CASCADE`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_states CASCADE`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_attachments CASCADE`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_scenarios CASCADE`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_objects CASCADE`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_generations CASCADE`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_sources CASCADE`);

    await q.query(`
      CREATE TABLE IF NOT EXISTS test_run_report_sources (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "testRunExecutionId" integer NOT NULL REFERENCES test_run_executions(id) ON DELETE CASCADE,
        "testRunIngestId" integer REFERENCES test_run_ingests(id) ON DELETE SET NULL,
        "sourceDigest" text NOT NULL,
        "githubRunAttempt" integer,
        "storageKey" text NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_report_source_execution_digest"
      ON test_run_report_sources ("testRunExecutionId", "sourceDigest")
    `);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_source_execution"
      ON test_run_report_sources ("testRunExecutionId")
    `);

    await q.query(`
      CREATE TABLE IF NOT EXISTS test_run_report_generations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "testRunExecutionId" integer NOT NULL REFERENCES test_run_executions(id) ON DELETE CASCADE,
        "sourceId" uuid NOT NULL REFERENCES test_run_report_sources(id) ON DELETE CASCADE,
        revision integer NOT NULL,
        status text NOT NULL,
        "claimToken" uuid,
        "attemptCount" integer NOT NULL DEFAULT 0,
        "errorSummary" text,
        "publishedAt" timestamptz,
        environment jsonb,
        executor jsonb,
        "overviewCache" jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_report_generation_execution_revision"
      ON test_run_report_generations ("testRunExecutionId", revision)
    `);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_generation_status"
      ON test_run_report_generations (status)
      WHERE status IN ('queued', 'processing')
    `);

    await q.query(`
      CREATE TABLE IF NOT EXISTS test_run_report_scenarios (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "generationId" uuid NOT NULL REFERENCES test_run_report_generations(id) ON DELETE CASCADE,
        "allureUuid" text NOT NULL,
        "historyId" text,
        "allureTestCaseId" text,
        "fullName" text,
        name text NOT NULL,
        "originalStatus" text NOT NULL,
        "statusDetails" jsonb,
        start bigint,
        stop bigint,
        labels jsonb NOT NULL DEFAULT '[]'::jsonb,
        links jsonb NOT NULL DEFAULT '[]'::jsonb,
        parameters jsonb NOT NULL DEFAULT '[]'::jsonb,
        description text,
        steps jsonb NOT NULL DEFAULT '[]'::jsonb,
        fixtures jsonb NOT NULL DEFAULT '{}'::jsonb,
        "testRunItemId" integer REFERENCES test_run_items(id) ON DELETE SET NULL,
        "mappingState" text NOT NULL,
        "isLatestAttempt" boolean NOT NULL DEFAULT false,
        "attemptOrder" integer NOT NULL DEFAULT 0,
        flags jsonb NOT NULL DEFAULT '{}'::jsonb
      )
    `);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_scenario_generation_latest"
      ON test_run_report_scenarios ("generationId", "isLatestAttempt")
    `);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_scenario_generation_uuid"
      ON test_run_report_scenarios ("generationId", "allureUuid")
    `);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_scenario_generation_history"
      ON test_run_report_scenarios ("generationId", "historyId")
    `);

    await q.query(`
      CREATE TABLE IF NOT EXISTS test_run_report_attachments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "generationId" uuid NOT NULL REFERENCES test_run_report_generations(id) ON DELETE CASCADE,
        "scenarioUuid" text NOT NULL,
        "stepPath" text,
        "fixtureKind" text,
        "zipSourcePath" text NOT NULL,
        "displayName" text NOT NULL,
        "mediaType" text NOT NULL,
        size integer,
        "storageKey" text NOT NULL
      )
    `);
    await q.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_attachment_generation"
      ON test_run_report_attachments ("generationId")
    `);
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_report_attachment_storage"
      ON test_run_report_attachments ("generationId", "storageKey")
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS test_run_report_attachments`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_scenarios`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_generations`);
    await q.query(`DROP TABLE IF EXISTS test_run_report_sources`);
  }
}
