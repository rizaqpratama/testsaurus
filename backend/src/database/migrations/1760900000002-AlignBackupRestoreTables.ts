import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The initial schema shipped several tables in a shape the entities have long since
 * outgrown, and no migration ever caught them up. Databases built from the migration
 * history therefore diverge from the entity metadata, which breaks any code path that
 * writes these tables — project restore being the first to hit it.
 *
 * Every statement is idempotent so this is a no-op where the schema is already correct.
 */
export class AlignBackupRestoreTables1760900000002 implements MigrationInterface {
  name = 'AlignBackupRestoreTables1760900000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // test_run_artifacts: fileName/fileUrl/fileSize -> originalName/storedName/size (+ stepIndex)
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ADD COLUMN IF NOT EXISTS "originalName" character varying`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ADD COLUMN IF NOT EXISTS "storedName" character varying`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ADD COLUMN IF NOT EXISTS "size" integer`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ADD COLUMN IF NOT EXISTS "stepIndex" integer`);
    await this.backfillFromLegacyColumn(queryRunner, 'test_run_artifacts', 'originalName', 'fileName');
    await this.backfillFromLegacyColumn(queryRunner, 'test_run_artifacts', 'storedName', 'fileUrl');
    await this.backfillFromLegacyColumn(queryRunner, 'test_run_artifacts', 'size', 'fileSize');
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" DROP COLUMN IF EXISTS "fileName"`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" DROP COLUMN IF EXISTS "fileUrl"`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" DROP COLUMN IF EXISTS "fileSize"`);
    await queryRunner.query(`UPDATE "test_run_artifacts" SET "originalName" = '' WHERE "originalName" IS NULL`);
    await queryRunner.query(`UPDATE "test_run_artifacts" SET "storedName" = '' WHERE "storedName" IS NULL`);
    await queryRunner.query(`UPDATE "test_run_artifacts" SET "size" = 0 WHERE "size" IS NULL`);
    await queryRunner.query(`UPDATE "test_run_artifacts" SET "mimeType" = 'application/octet-stream' WHERE "mimeType" IS NULL`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ALTER COLUMN "originalName" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ALTER COLUMN "storedName" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ALTER COLUMN "size" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "test_run_artifacts" ALTER COLUMN "mimeType" SET NOT NULL`);

    // test_run_items: Jira comment tracking
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "jiraCommentId" character varying`);
    await queryRunner.query(`ALTER TABLE "test_run_items" ADD COLUMN IF NOT EXISTS "jiraPostedAt" TIMESTAMP`);

    // knowledge_documents: title/content -> name/description/source metadata
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "name" character varying`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "description" text`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "sourceType" character varying(20)`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "storedFileKey" text`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "contentLength" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "chunkCount" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "indexedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`);
    await this.backfillFromLegacyColumn(queryRunner, 'knowledge_documents', 'name', 'title');
    await queryRunner.query(`UPDATE "knowledge_documents" SET "name" = '' WHERE "name" IS NULL`);
    await queryRunner.query(`UPDATE "knowledge_documents" SET "sourceType" = 'manual' WHERE "sourceType" IS NULL`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" DROP COLUMN IF EXISTS "title"`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" DROP COLUMN IF EXISTS "content"`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ALTER COLUMN "name" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ALTER COLUMN "sourceType" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "knowledge_documents" ALTER COLUMN "sourceUrl" TYPE text`);

    // ai_chat_sessions / ai_chat_messages
    await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD COLUMN IF NOT EXISTS "title" character varying(200)`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" ADD COLUMN IF NOT EXISTS "references" jsonb`);
    await queryRunner.query(`ALTER TABLE "ai_chat_messages" ADD COLUMN IF NOT EXISTS "knowledgeReferences" jsonb`);

    // ai_chat_feedback: message-only feedback -> session/project/user scoped feedback
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ADD COLUMN IF NOT EXISTS "sessionId" integer`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ADD COLUMN IF NOT EXISTS "projectId" integer`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ADD COLUMN IF NOT EXISTS "userId" integer`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ADD COLUMN IF NOT EXISTS "payload" jsonb`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" DROP COLUMN IF EXISTS "comment"`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ALTER COLUMN "messageId" DROP NOT NULL`);
    // Rows predating the session/project/user columns cannot be backfilled — the old
    // shape carries no way to derive them, so drop them before enforcing NOT NULL.
    await queryRunner.query(`DELETE FROM "ai_chat_feedback" WHERE "sessionId" IS NULL OR "projectId" IS NULL OR "userId" IS NULL`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ALTER COLUMN "sessionId" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ALTER COLUMN "projectId" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ALTER COLUMN "userId" SET NOT NULL`);
  }

  /** Copies a legacy column into its replacement, skipping databases where it is already gone. */
  private async backfillFromLegacyColumn(
    queryRunner: QueryRunner,
    table: string,
    target: string,
    legacy: string,
  ): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = current_schema() AND table_name = '${table}' AND column_name = '${legacy}'
        ) THEN
          EXECUTE 'UPDATE "${table}" SET "${target}" = "${legacy}" WHERE "${target}" IS NULL';
        END IF;
      END $$
    `);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Irreversible: the pre-alignment columns held data that cannot be reconstructed.
  }
}
