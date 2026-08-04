import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Enables pg_trgm so test case search can be typo-tolerant.
 *
 * The GIN trigram indexes back both `ILIKE '%…%'` (unanchored substring match,
 * which no btree can serve) and the `word_similarity` fuzzy ranking. Without
 * them every search is a sequential scan — there is currently no index at all
 * on title or refId.
 *
 * `content` is deliberately left unindexed: trigram-indexing full Gherkin
 * bodies is expensive to build and maintain, and fuzzy matching across a whole
 * document mostly produces noise. Content stays substring-matched.
 */
export class EnableTrigramSearch1760900000003 implements MigrationInterface {
  name = 'EnableTrigramSearch1760900000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_cases_title_trgm"
      ON "test_cases" USING gin ("title" gin_trgm_ops)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_test_cases_refId_trgm"
      ON "test_cases" USING gin ("refId" gin_trgm_ops)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tags_name_trgm"
      ON "tags" USING gin ("name" gin_trgm_ops)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tags_name_trgm"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_cases_refId_trgm"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_cases_title_trgm"`);
    // The extension is intentionally left installed — other objects may depend
    // on it, and dropping it would cascade.
  }
}
