import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LlmModelCardsAndChatModelSelection1750500000000 implements MigrationInterface {
  name = 'LlmModelCardsAndChatModelSelection1750500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "llm_model_cards" (
        "id" SERIAL NOT NULL,
        "kind" character varying(20) NOT NULL,
        "ownerUserId" integer,
        "displayName" character varying NOT NULL,
        "provider" character varying(32) NOT NULL,
        "model" character varying NOT NULL,
        "baseUrl" text,
        "glmApiMode" character varying(32),
        "temperature" double precision,
        "maxOutputTokens" integer,
        "encryptedSecret" text,
        "enabled" boolean NOT NULL DEFAULT true,
        "supportsChatTools" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_llm_model_cards" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "llm_model_cards"
      ADD CONSTRAINT "FK_llm_model_cards_ownerUserId"
      FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_llm_model_cards_ownerUserId" ON "llm_model_cards" ("ownerUserId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_llm_model_cards_kind_enabled" ON "llm_model_cards" ("kind", "enabled")`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "llm_platform_settings" (
        "id" integer NOT NULL DEFAULT 1,
        "defaultSystemModelCardId" integer,
        CONSTRAINT "PK_llm_platform_settings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_llm_platform_settings_singleton" CHECK ("id" = 1)
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "llm_platform_settings"
      ADD CONSTRAINT "FK_llm_platform_settings_defaultCard"
      FOREIGN KEY ("defaultSystemModelCardId") REFERENCES "llm_model_cards"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      INSERT INTO "llm_platform_settings" ("id", "defaultSystemModelCardId")
      SELECT 1, NULL
      WHERE NOT EXISTS (SELECT 1 FROM "llm_platform_settings" WHERE "id" = 1)
    `);

    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "selectedModelCardId" integer`);
    await queryRunner.query(`
      ALTER TABLE "ai_chat_sessions"
      ADD CONSTRAINT "FK_ai_chat_sessions_selectedModelCardId"
      FOREIGN KEY ("selectedModelCardId") REFERENCES "llm_model_cards"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`ALTER TABLE "ai_chat_messages" ADD COLUMN IF NOT EXISTS "usedLlmModelCardId" integer`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" ADD COLUMN IF NOT EXISTS "usedLlmProvider" character varying(32)`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" ADD COLUMN IF NOT EXISTS "usedLlmModelCardLabel" character varying(200)`);
    await queryRunner.query(`
      ALTER TABLE "ai_chat_messages"
      ADD CONSTRAINT "FK_ai_chat_messages_usedLlmModelCardId"
      FOREIGN KEY ("usedLlmModelCardId") REFERENCES "llm_model_cards"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" DROP CONSTRAINT IF EXISTS "FK_ai_chat_messages_usedLlmModelCardId"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" DROP COLUMN IF EXISTS "usedLlmModelCardLabel"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" DROP COLUMN IF EXISTS "usedLlmProvider"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" DROP COLUMN IF EXISTS "usedLlmModelCardId"`);

    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP CONSTRAINT IF EXISTS "FK_ai_chat_sessions_selectedModelCardId"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP COLUMN IF EXISTS "selectedModelCardId"`);

    await queryRunner.query(`DROP TABLE IF EXISTS "llm_platform_settings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "llm_model_cards"`);
  }
}
