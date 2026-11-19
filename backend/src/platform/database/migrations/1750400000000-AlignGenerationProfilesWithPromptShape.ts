import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * InitialSchema originally created `generation_profiles` with LLM sampling columns
 * (`model`, `temperature`, `maxTokens`). The app entity is a prompt-style profile
 * (`description`, `content`). This migration upgrades legacy databases; greenfield
 * installs use the corrected InitialSchema DDL.
 */
export class AlignGenerationProfilesWithPromptShape1750400000000 implements MigrationInterface {
  name = 'AlignGenerationProfilesWithPromptShape1750400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasModel = await queryRunner.hasColumn('generation_profiles', 'model');
    if (!hasModel) {
      return;
    }

    await queryRunner.query(`
      ALTER TABLE "generation_profiles"
      ADD COLUMN IF NOT EXISTS "description" text
    `);
    await queryRunner.query(`
      ALTER TABLE "generation_profiles"
      ADD COLUMN IF NOT EXISTS "content" text
    `);

    await queryRunner.query(`
      UPDATE "generation_profiles"
      SET "content" =
        '# Migrated legacy generation settings' || chr(10) || chr(10) ||
        '**Model:** ' || COALESCE("model", '') || chr(10) ||
        '**Temperature:** ' || COALESCE("temperature"::text, '') || chr(10) ||
        '**Max tokens:** ' || COALESCE("maxTokens"::text, '') || chr(10) || chr(10) ||
        '_Replace this block with your scenario-generation instructions._'
      WHERE "content" IS NULL OR trim("content") = ''
    `);

    await queryRunner.query(`
      ALTER TABLE "generation_profiles"
      ALTER COLUMN "content" SET NOT NULL
    `);

    await queryRunner.query(`ALTER TABLE "generation_profiles" DROP COLUMN "model"`);
    await queryRunner.query(`ALTER TABLE "generation_profiles" DROP COLUMN "temperature"`);
    await queryRunner.query(`ALTER TABLE "generation_profiles" DROP COLUMN "maxTokens"`);
  }

  public async down(): Promise<void> {
    throw new Error(
      'AlignGenerationProfilesWithPromptShape1750400000000 is irreversible; restore from backup if needed.',
    );
  }
}
