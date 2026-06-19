import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAiChatContextFiles1750700000000 implements MigrationInterface {
  name = 'CreateAiChatContextFiles1750700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_chat_context_files" (
        "id" SERIAL PRIMARY KEY,
        "sessionId" integer NOT NULL,
        "projectId" integer NOT NULL,
        "userId" integer NOT NULL,
        "name" character varying(255) NOT NULL,
        "mimeType" character varying(128) NOT NULL,
        "scope" character varying(32) NOT NULL DEFAULT 'session_temp',
        "storedFileKey" text,
        "extractedText" text NOT NULL,
        "contentLength" integer NOT NULL DEFAULT 0,
        "promotedKnowledgeDocumentId" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "FK_ai_chat_context_files_session" FOREIGN KEY ("sessionId") REFERENCES "ai_chat_sessions"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_chat_context_files_session_user"
      ON "ai_chat_context_files" ("sessionId", "userId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_ai_chat_context_files_session_user"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_chat_context_files"`);
  }
}

