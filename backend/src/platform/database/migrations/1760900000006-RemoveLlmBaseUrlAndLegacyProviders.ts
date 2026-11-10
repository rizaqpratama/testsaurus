import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Drops the per-card LLM base URL and retires the providers that only existed to
 * use it.
 *
 * `baseUrl` let anyone with card-write access redirect a card at an arbitrary
 * endpoint, and the server would then send that card's decrypted API key there —
 * a credential-exfiltration primitive with no validation in front of it. Nothing
 * legitimate needed it: every remaining provider (openai, gemini, anthropic) has
 * exactly one official endpoint.
 *
 * `glm` in OpenAI-compatible mode *required* a baseUrl, and `ollama` was nothing
 * but a baseUrl, so both go with it. Their rows are disabled rather than deleted
 * so the audit trail and display names survive; an operator can see what was
 * turned off and why.
 *
 * Ordering matters: the platform default and any session pointing at one of these
 * cards has to be cleared *before* the rows are disabled, or `assertUserCanUseCard`
 * starts throwing "Model card is disabled" and those chat sessions break outright
 * instead of falling back to the default.
 */
export class RemoveLlmBaseUrlAndLegacyProviders1760900000006 implements MigrationInterface {
  name = 'RemoveLlmBaseUrlAndLegacyProviders1760900000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 'minimax' never made it into the provider enum but is named throughout the
    // older docs, so sweep it too in case a row was hand-inserted.
    const retired = `SELECT "id" FROM "llm_model_cards" WHERE "provider" IN ('glm', 'ollama', 'minimax')`;

    await queryRunner.query(`
      UPDATE "llm_platform_settings"
      SET "defaultSystemModelCardId" = NULL
      WHERE "defaultSystemModelCardId" IN (${retired})
    `);

    await queryRunner.query(`
      UPDATE "ai_chat_sessions"
      SET "selectedModelCardId" = NULL
      WHERE "selectedModelCardId" IN (${retired})
    `);

    await queryRunner.query(`
      UPDATE "llm_model_cards"
      SET "enabled" = false
      WHERE "provider" IN ('glm', 'ollama', 'minimax')
    `);

    await queryRunner.query(`ALTER TABLE "llm_model_cards" DROP COLUMN IF EXISTS "baseUrl"`);
    await queryRunner.query(`ALTER TABLE "llm_model_cards" DROP COLUMN IF EXISTS "glmApiMode"`);
  }

  /**
   * Restores the columns so an older build can boot, but the values are gone —
   * nothing recorded them before the drop. Retired cards stay disabled on the way
   * back down, since re-enabling a card whose endpoint no longer exists would only
   * produce runtime failures.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "llm_model_cards" ADD COLUMN IF NOT EXISTS "baseUrl" text`);
    await queryRunner.query(
      `ALTER TABLE "llm_model_cards" ADD COLUMN IF NOT EXISTS "glmApiMode" character varying(32)`,
    );
  }
}
