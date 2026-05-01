import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPromptVersionToAiChatMessages1704176100000 implements MigrationInterface {
  name = 'AddPromptVersionToAiChatMessages1704176100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "ai_chat_messages"
      ADD COLUMN IF NOT EXISTS "promptVersion" character varying(20)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "ai_chat_messages"
      DROP COLUMN IF EXISTS "promptVersion"
    `);
  }
}
