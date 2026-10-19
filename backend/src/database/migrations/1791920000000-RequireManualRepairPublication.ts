import { MigrationInterface, QueryRunner } from 'typeorm';

/** Deploy with the old publisher stopped; old queue entries require a fresh click. */
export class RequireManualRepairPublication1791920000000 implements MigrationInterface {
  name = 'RequireManualRepairPublication1791920000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE automation_repair_jobs ADD COLUMN "publicationRequestedAt" timestamp NULL`);
    await runner.query(`UPDATE automation_repair_jobs SET "publicationStatus" = 'off',
      "publicationLeaseToken" = NULL, "publicationLeaseExpiresAt" = NULL
      WHERE "pullRequestUrl" IS NULL AND "publicationStatus" IN ('pending', 'publishing')`);
  }
  async down(runner: QueryRunner): Promise<void> {
    // Do not restore an automatic publication queue during rollback.
    await runner.query(`ALTER TABLE automation_repair_jobs DROP COLUMN "publicationRequestedAt"`);
  }
}
