import { MigrationInterface, QueryRunner } from 'typeorm';

export class UsePlatformRepairPublishing1791880000000 implements MigrationInterface {
  name = 'UsePlatformRepairPublishing1791880000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE automation_repair_settings DROP COLUMN "publisherToken", DROP COLUMN "autoPublishDraft"`);
  }

  async down(q: QueryRunner): Promise<void> {
    // Removed project credentials cannot be recovered by rolling back the schema.
    await q.query(`ALTER TABLE automation_repair_settings ADD COLUMN "publisherToken" text, ADD COLUMN "autoPublishDraft" boolean NOT NULL DEFAULT false`);
  }
}
