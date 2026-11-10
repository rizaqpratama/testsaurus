import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAiChatIntentState1750900000000 implements MigrationInterface {
  name = 'AddAiChatIntentState1750900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "activeIntent" character varying(64)`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "lastStableIntent" character varying(64)`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "activeWorkflowRunId" integer`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "pendingAction" jsonb`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "intentHistory" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP COLUMN IF EXISTS "intentHistory"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP COLUMN IF EXISTS "pendingAction"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP COLUMN IF EXISTS "activeWorkflowRunId"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP COLUMN IF EXISTS "lastStableIntent"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP COLUMN IF EXISTS "activeIntent"`);
  }
}
