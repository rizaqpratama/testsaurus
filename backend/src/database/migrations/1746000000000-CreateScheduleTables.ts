import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateScheduleTables1746000000000 implements MigrationInterface {
  name = 'CreateScheduleTables1746000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "schedule_execution_status_enum" AS ENUM ('running', 'completed', 'failed')
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "schedules" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "jobType" character varying NOT NULL,
        "payload" jsonb,
        "cronExpression" character varying NOT NULL,
        "timezone" character varying NOT NULL DEFAULT 'UTC',
        "isEnabled" boolean NOT NULL DEFAULT true,
        "projectId" integer,
        "lastRunAt" TIMESTAMP WITH TIME ZONE,
        "nextRunAt" TIMESTAMP WITH TIME ZONE,
        "lastErrorAt" TIMESTAMP WITH TIME ZONE,
        "lastErrorMessage" text,
        "executionCount" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_schedules_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_schedules_projectId"
      ON "schedules" ("projectId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_schedules_isEnabled"
      ON "schedules" ("isEnabled")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_schedules_jobType"
      ON "schedules" ("jobType")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "schedule_executions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "scheduleId" uuid NOT NULL,
        "status" "schedule_execution_status_enum" NOT NULL,
        "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "finishedAt" TIMESTAMP WITH TIME ZONE,
        "result" jsonb,
        "error" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_schedule_executions_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_schedule_executions_scheduleId"
      ON "schedule_executions" ("scheduleId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_schedule_executions_status"
      ON "schedule_executions" ("status")
    `);

    await queryRunner.query(`
      ALTER TABLE "schedule_executions"
      ADD CONSTRAINT "FK_schedule_executions_scheduleId_schedules_id"
      FOREIGN KEY ("scheduleId")
      REFERENCES "schedules"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "schedule_executions"
      DROP CONSTRAINT IF EXISTS "FK_schedule_executions_scheduleId_schedules_id"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_schedule_executions_status"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_schedule_executions_scheduleId"
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS "schedule_executions"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_schedules_jobType"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_schedules_isEnabled"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_schedules_projectId"
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS "schedules"
    `);
    await queryRunner.query(`
      DROP TYPE IF EXISTS "schedule_execution_status_enum"
    `);
  }
}
