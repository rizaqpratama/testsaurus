import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNativeAllureReports1793300000000 implements MigrationInterface {
  name = 'CreateNativeAllureReports1793300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE test_run_executions
        ADD COLUMN IF NOT EXISTS "reportAttemptId" uuid NOT NULL DEFAULT gen_random_uuid(),
        ADD COLUMN IF NOT EXISTS "reportGithubAttempt" integer NULL;
      ALTER TABLE test_run_ingests
        ADD COLUMN IF NOT EXISTS "reportAttemptId" uuid NULL,
        ADD COLUMN IF NOT EXISTS "artifactsComplete" boolean NOT NULL DEFAULT false;

      CREATE TABLE IF NOT EXISTS test_run_report_objects (
        "storageKey" text PRIMARY KEY,
        digest varchar(64) NOT NULL,
        "objectType" varchar(16) NOT NULL,
        state varchar(16) NOT NULL DEFAULT 'staging',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS test_run_report_sources (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "testRunId" integer NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
        "testRunExecutionId" integer NOT NULL REFERENCES test_run_executions(id) ON DELETE CASCADE,
        "attemptId" uuid NOT NULL,
        digest varchar(64) NOT NULL,
        "storageKey" text NOT NULL,
        "hasAllure" boolean NOT NULL DEFAULT false,
        "githubRunAttempt" integer NOT NULL DEFAULT 1,
        "manifestVersion" integer NOT NULL DEFAULT 1,
        "entryInventory" jsonb NOT NULL DEFAULT '[]'::jsonb,
        diagnostics jsonb NOT NULL DEFAULT '[]'::jsonb,
        "executionSnapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "mappingItems" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_test_run_report_sources_revision"
          UNIQUE ("testRunExecutionId", "attemptId", "githubRunAttempt", digest)
      );
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_sources_run" ON test_run_report_sources ("testRunId");

      CREATE TABLE IF NOT EXISTS test_run_report_generations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "sourceId" uuid NOT NULL REFERENCES test_run_report_sources(id) ON DELETE CASCADE,
        "testRunId" integer NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
        "testRunExecutionId" integer NOT NULL REFERENCES test_run_executions(id) ON DELETE CASCADE,
        "attemptId" uuid NOT NULL,
        "parserVersion" integer NOT NULL DEFAULT 1,
        status varchar(20) NOT NULL DEFAULT 'queued',
        "attemptCount" integer NOT NULL DEFAULT 0,
        "progressCompleted" integer NOT NULL DEFAULT 0,
        "progressTotal" integer NULL,
        "failureCode" varchar(64) NULL,
        diagnostics jsonb NOT NULL DEFAULT '[]'::jsonb,
        "nextAttemptAt" timestamp NOT NULL DEFAULT now(),
        "leaseToken" uuid NULL,
        "leaseExpiresAt" timestamp NULL,
        "heartbeatAt" timestamp NULL,
        "lastAttemptAt" timestamp NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_generations_queue"
        ON test_run_report_generations (status, "nextAttemptAt");
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_generations_source"
        ON test_run_report_generations ("sourceId", "parserVersion");
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_generations_execution"
        ON test_run_report_generations ("testRunExecutionId", "createdAt");

      CREATE TABLE IF NOT EXISTS test_run_report_states (
        "testRunExecutionId" integer PRIMARY KEY REFERENCES test_run_executions(id) ON DELETE CASCADE,
        "attemptId" uuid NOT NULL,
        "sourceId" uuid NULL REFERENCES test_run_report_sources(id) ON DELETE SET NULL,
        "currentGenerationId" uuid NULL REFERENCES test_run_report_generations(id) ON DELETE SET NULL,
        "previousGenerationId" uuid NULL REFERENCES test_run_report_generations(id) ON DELETE SET NULL,
        "pendingGenerationId" uuid NULL REFERENCES test_run_report_generations(id) ON DELETE SET NULL,
        status varchar(20) NOT NULL DEFAULT 'unavailable',
        reason varchar(64) NULL,
        "updatedAt" timestamp NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS test_run_report_scenarios (
        id varchar(256) NOT NULL,
        "generationId" uuid NOT NULL REFERENCES test_run_report_generations(id) ON DELETE CASCADE,
        name varchar(512) NOT NULL,
        "fullName" text NULL,
        "originalUuid" varchar(256) NULL,
        "historyId" varchar(256) NULL,
        bundle varchar(512) NOT NULL,
        status varchar(16) NOT NULL,
        "durationMs" bigint NULL,
        start bigint NULL,
        stop bigint NULL,
        suite text[] NOT NULL DEFAULT '{}'::text[],
        tags text[] NOT NULL DEFAULT '{}'::text[],
        parameters jsonb NOT NULL DEFAULT '[]'::jsonb,
        mapping varchar(16) NOT NULL,
        "testCaseId" integer NULL,
        "tcRefId" varchar(256) NULL,
        "attemptCount" integer NOT NULL DEFAULT 1,
        flaky boolean NOT NULL DEFAULT false,
        muted boolean NOT NULL DEFAULT false,
        detail jsonb NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        PRIMARY KEY ("generationId", id)
      );
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_generation" ON test_run_report_scenarios ("generationId");
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_outcome" ON test_run_report_scenarios ("generationId", status);
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_name" ON test_run_report_scenarios ("generationId", name);
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_duration" ON test_run_report_scenarios ("generationId", "durationMs");
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_mapping" ON test_run_report_scenarios ("generationId", mapping);
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_suite" ON test_run_report_scenarios USING gin (suite);
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_scenarios_tags" ON test_run_report_scenarios USING gin (tags);

      CREATE TABLE IF NOT EXISTS test_run_report_attachments (
        id varchar(256) NOT NULL,
        "generationId" uuid NOT NULL REFERENCES test_run_report_generations(id) ON DELETE CASCADE,
        "sourcePath" text NOT NULL,
        "mimeType" varchar(128) NOT NULL,
        size bigint NOT NULL,
        "storageKey" text NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        PRIMARY KEY ("generationId", id)
      );
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_attachments_generation"
        ON test_run_report_attachments ("generationId");

      CREATE TABLE IF NOT EXISTS test_run_report_cleanup_tasks (
        id serial PRIMARY KEY,
        "storageKey" text NOT NULL UNIQUE,
        "attemptCount" integer NOT NULL DEFAULT 0,
        "nextAttemptAt" timestamp NOT NULL DEFAULT now(),
        "leaseToken" uuid NULL,
        "leaseExpiresAt" timestamp NULL,
        "lastErrorCode" text NULL,
        "createdAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS "IDX_test_run_report_cleanup_queue"
        ON test_run_report_cleanup_tasks ("nextAttemptAt", "leaseExpiresAt");
      ALTER TABLE test_run_report_sources ADD COLUMN IF NOT EXISTS "githubRunAttempt" integer NOT NULL DEFAULT 1;
      UPDATE test_run_report_sources SET "githubRunAttempt" = COALESCE(("executionSnapshot"->>'githubAttempt')::integer, 1);
      ALTER TABLE test_run_report_sources DROP CONSTRAINT IF EXISTS "UQ_test_run_report_sources_revision";
      ALTER TABLE test_run_report_sources ADD CONSTRAINT "UQ_test_run_report_sources_revision"
        UNIQUE ("testRunExecutionId", "attemptId", "githubRunAttempt", digest);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS test_run_report_cleanup_tasks;
      DROP TABLE IF EXISTS test_run_report_attachments;
      DROP TABLE IF EXISTS test_run_report_scenarios;
      DROP TABLE IF EXISTS test_run_report_states;
      DROP TABLE IF EXISTS test_run_report_generations;
      DROP TABLE IF EXISTS test_run_report_sources;
      DROP TABLE IF EXISTS test_run_report_objects;
      ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "reportAttemptId";
      ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "artifactsComplete";
      ALTER TABLE test_run_executions DROP COLUMN IF EXISTS "reportGithubAttempt";
      ALTER TABLE test_run_executions DROP COLUMN IF EXISTS "reportAttemptId";
    `);
  }
}
