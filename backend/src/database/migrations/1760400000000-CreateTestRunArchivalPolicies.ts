import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestRunArchivalPolicies1760400000000 implements MigrationInterface {
  name = 'CreateTestRunArchivalPolicies1760400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_run_archival_policies" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "projectId" integer NOT NULL,
        "scheduleId" uuid NOT NULL,
        "statusMode" character varying(16),
        "statuses" text[] NOT NULL DEFAULT '{}',
        "nameMode" character varying(16),
        "namePattern" text,
        "executionMode" character varying(16),
        "olderThanDays" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_archival_policies_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_run_archival_policies_projectId"
      ON "test_run_archival_policies" ("projectId")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_test_run_archival_policies_scheduleId"
      ON "test_run_archival_policies" ("scheduleId")
    `);

    await queryRunner.query(`
      ALTER TABLE "test_run_archival_policies"
      ADD CONSTRAINT "FK_test_run_archival_policies_scheduleId_schedules_id"
      FOREIGN KEY ("scheduleId")
      REFERENCES "schedules"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "test_run_archival_policies"
      DROP CONSTRAINT IF EXISTS "FK_test_run_archival_policies_scheduleId_schedules_id"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_archival_policies_scheduleId"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_test_run_archival_policies_projectId"
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS "test_run_archival_policies"
    `);
  }
}
