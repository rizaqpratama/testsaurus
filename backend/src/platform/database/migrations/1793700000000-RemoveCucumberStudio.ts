import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removes the Cucumber Studio integration's storage: the migration-skip tables
 * (current name, historical singular name and the archive left by
 * RepairCucumberMigrationSkips1793600000000) and the per-user credentials.
 *
 * Test cases already imported from Cucumber Studio are ordinary test cases and
 * stay; their `cucumberStudioId` / `cucumberStudioProjectId` metadata rows are
 * plain key/value data and are left untouched.
 */
export class RemoveCucumberStudio1793700000000 implements MigrationInterface {
  name = 'RemoveCucumberStudio1793700000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE IF EXISTS "cucumber_migration_skips"');
    await runner.query('DROP TABLE IF EXISTS "cucumber_migration_skip"');
    await runner.query('DROP TABLE IF EXISTS "cucumber_migration_skip_legacy_1793600000000"');
    await runner.query('DROP SEQUENCE IF EXISTS "cucumber_migration_skips_repair_1793600000000_id_seq"');
    await runner.query(`ALTER TABLE "users"
      DROP COLUMN IF EXISTS "cucumberAccessToken",
      DROP COLUMN IF EXISTS "cucumberClientId",
      DROP COLUMN IF EXISTS "cucumberUid"`);
  }

  /** Restores the empty schema only; dropped skips and credentials are not recoverable. */
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "cucumberAccessToken" text,
      ADD COLUMN IF NOT EXISTS "cucumberClientId" character varying,
      ADD COLUMN IF NOT EXISTS "cucumberUid" character varying`);
    await runner.query(`CREATE TABLE IF NOT EXISTS "cucumber_migration_skips" (
      id serial PRIMARY KEY,
      "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      "cucumberProjectId" varchar(255) NOT NULL,
      "entityType" varchar(32) NOT NULL,
      "entityId" varchar(255) NOT NULL,
      reason text,
      "actorId" integer REFERENCES users(id) ON DELETE SET NULL,
      "actorSub" varchar(512),
      "createdAt" timestamp NOT NULL DEFAULT now(),
      CONSTRAINT "UQ_cucumber_migration_skips_scope_entity" UNIQUE ("projectId", "cucumberProjectId", "entityType", "entityId")
    )`);
  }
}
