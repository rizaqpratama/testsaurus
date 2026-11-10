import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGithubCheckAndIngestTable1750100000000 implements MigrationInterface {
  name = 'AddGithubCheckAndIngestTable1750100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_runs" ADD COLUMN IF NOT EXISTS "githubCheckRunId" character varying`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_run_ingests" (
        "id" SERIAL NOT NULL,
        "idempotencyKey" character varying NOT NULL,
        "testRunId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_ingests_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_test_run_ingests_idempotency_key" UNIQUE ("idempotencyKey"),
        CONSTRAINT "FK_test_run_ingests_test_run" FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_run_ingests_testRunId" ON "test_run_ingests" ("testRunId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_test_run_ingests_testRunId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_ingests"`);
    await queryRunner.query(`ALTER TABLE "test_runs" DROP COLUMN IF EXISTS "githubCheckRunId"`);
  }
}
