import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTestRunNotificationConfigs1761300000000 implements MigrationInterface {
  name = 'AddTestRunNotificationConfigs1761300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "test_run_notification_configs" (
        "testRunId" integer NOT NULL,
        "channel" character varying NOT NULL DEFAULT 'google_chat',
        "enabled" boolean NOT NULL DEFAULT false,
        "webhookUrl" text,
        "lastNotifiedAt" TIMESTAMP,
        "lastNotifiedExecutionId" integer,
        "lastError" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_notification_configs_testRunId" PRIMARY KEY ("testRunId"),
        CONSTRAINT "FK_test_run_notification_configs_testRunId"
          FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_notification_configs"`);
  }
}
