import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTestRunBambooBuilds1750600000000 implements MigrationInterface {
  name = 'AddTestRunBambooBuilds1750600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_run_bamboo_builds" (
        "id" SERIAL NOT NULL,
        "testRunId" integer NOT NULL,
        "planKey" character varying NOT NULL,
        "buildNumber" character varying,
        "buildResultKey" character varying,
        "buildUrl" character varying,
        "queuedAt" TIMESTAMP,
        "triggeredByUserId" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_run_bamboo_builds_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_test_run_bamboo_builds_testRunId" UNIQUE ("testRunId")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "test_run_bamboo_builds"
      ADD CONSTRAINT "FK_test_run_bamboo_builds_testRunId"
      FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_bamboo_builds" DROP CONSTRAINT IF EXISTS "FK_test_run_bamboo_builds_testRunId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_bamboo_builds"`);
  }
}
