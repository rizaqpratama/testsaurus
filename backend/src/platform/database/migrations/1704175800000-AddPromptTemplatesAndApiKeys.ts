import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPromptTemplatesAndApiKeys1704175800000 implements MigrationInterface {
  name = 'AddPromptTemplatesAndApiKeys1704175800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "prompt_versions" (
        "id" SERIAL PRIMARY KEY,
        "label" character varying NOT NULL,
        "isActive" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "prompt_blocks" (
        "id" SERIAL PRIMARY KEY,
        "versionId" integer NOT NULL,
        "key" character varying NOT NULL,
        "content" text NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_prompt_blocks_versionId" ON "prompt_blocks" ("versionId")`);

    await queryRunner.query(`
      CREATE TABLE "api_keys" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "name" character varying NOT NULL,
        "keyPrefix" character varying NOT NULL,
        "keyHash" text NOT NULL,
        "scopes" text NOT NULL DEFAULT '{}',
        "projectIds" text,
        "expiresAt" TIMESTAMP,
        "lastUsedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_api_keys_userId" ON "api_keys" ("userId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "api_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "prompt_blocks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "prompt_versions"`);
  }
}
