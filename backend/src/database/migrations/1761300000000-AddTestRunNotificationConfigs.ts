import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTestRunNotificationConfigs1761300000000 implements MigrationInterface {
  name = 'AddTestRunNotificationConfigs1761300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "project_google_chat_notification_settings" (
        "projectId" integer NOT NULL,
        "webhookUrl" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_google_chat_notification_settings_projectId" PRIMARY KEY ("projectId"),
        CONSTRAINT "FK_project_google_chat_notification_settings_projectId"
          FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "test_run_notification_configs" (
        "testRunId" integer NOT NULL,
        "enabled" boolean NOT NULL DEFAULT false,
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
    await queryRunner.query(`DROP TABLE IF EXISTS "project_google_chat_notification_settings"`);
  }
}
