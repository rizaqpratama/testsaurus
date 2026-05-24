import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkflowRuntimeTables1750800000000 implements MigrationInterface {
  name = 'CreateWorkflowRuntimeTables1750800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_runs" (
        "id" SERIAL PRIMARY KEY,
        "workflowType" varchar(64) NOT NULL,
        "entrypoint" varchar(128) NOT NULL,
        "actorUserId" integer NOT NULL,
        "projectId" integer NOT NULL,
        "sessionId" integer,
        "idempotencyKey" varchar(128),
        "status" varchar(16) NOT NULL DEFAULT 'running',
        "input" jsonb,
        "result" jsonb,
        "error" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_run_events" (
        "id" SERIAL PRIMARY KEY,
        "runId" integer NOT NULL,
        "type" varchar(32) NOT NULL,
        "nodeKey" varchar(128),
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_run_node_executions" (
        "id" SERIAL PRIMARY KEY,
        "runId" integer NOT NULL,
        "nodeKey" varchar(128) NOT NULL,
        "promptTemplateKey" varchar(128),
        "promptVersionLabel" varchar(64),
        "resolvedPromptText" text,
        "input" jsonb,
        "output" jsonb,
        "latencyMs" integer,
        "outcome" varchar(16) NOT NULL DEFAULT 'completed',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_runs_type_entry_idempotency" ON "workflow_runs" ("workflowType", "entrypoint", "idempotencyKey")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_run_events_run_id" ON "workflow_run_events" ("runId")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_run_node_exec_run_id" ON "workflow_run_node_executions" ("runId")');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_run_node_exec_run_id"');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_run_events_run_id"');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_runs_type_entry_idempotency"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_run_node_executions"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_run_events"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_runs"');
  }
}
