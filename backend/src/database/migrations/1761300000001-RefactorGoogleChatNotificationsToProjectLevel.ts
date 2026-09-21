import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RefactorGoogleChatNotificationsToProjectLevel1761300000001 implements MigrationInterface {
  name = 'RefactorGoogleChatNotificationsToProjectLevel1761300000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const webhookColumn = await queryRunner.query(`
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'test_run_notification_configs'
        AND column_name = 'webhookUrl'
      LIMIT 1
    `);

    if (webhookColumn.length === 0) {
      return;
    }

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "project_google_chat_notification_settings" (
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
      INSERT INTO "project_google_chat_notification_settings" ("projectId", "webhookUrl", "createdAt", "updatedAt")
      SELECT DISTINCT ON (tr."projectId")
        tr."projectId",
        config."webhookUrl",
        now(),
        now()
      FROM "test_run_notification_configs" config
      INNER JOIN "test_runs" tr ON tr."id" = config."testRunId"
      WHERE config."webhookUrl" IS NOT NULL
      ON CONFLICT ("projectId") DO NOTHING
    `);

    await queryRunner.query(`ALTER TABLE "test_run_notification_configs" DROP COLUMN "webhookUrl"`);

    const channelColumn = await queryRunner.query(`
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'test_run_notification_configs'
        AND column_name = 'channel'
      LIMIT 1
    `);

    if (channelColumn.length > 0) {
      await queryRunner.query(`ALTER TABLE "test_run_notification_configs" DROP COLUMN "channel"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const projectTable = await queryRunner.query(`
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = 'project_google_chat_notification_settings'
      LIMIT 1
    `);

    if (projectTable.length === 0) {
      return;
    }

    await queryRunner.query(`
      ALTER TABLE "test_run_notification_configs"
      ADD COLUMN IF NOT EXISTS "channel" character varying NOT NULL DEFAULT 'google_chat'
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_notification_configs"
      ADD COLUMN IF NOT EXISTS "webhookUrl" text
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_google_chat_notification_settings"`);
  }
}
