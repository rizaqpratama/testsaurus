import { MigrationInterface, QueryRunner } from 'typeorm';

export class ConfigureAutomationRepairs1791800000000 implements MigrationInterface {
  name = 'ConfigureAutomationRepairs1791800000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE automation_repair_settings (
      "projectId" integer PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      enabled boolean NOT NULL DEFAULT true,
      "baseBranch" varchar(255) NOT NULL DEFAULT 'master',
      "sourceMode" varchar(32) NOT NULL DEFAULT 'latest_branch',
      "autoPublishDraft" boolean NOT NULL DEFAULT false,
      "publisherToken" text,
      "updatedAt" timestamp NOT NULL DEFAULT now()
    )`);
    await q.query(`CREATE TABLE automation_repair_workers (
      "workerId" varchar(255) PRIMARY KEY,
      repository varchar(255) NOT NULL,
      "lastSeenAt" timestamp NOT NULL
    )`);
    await q.query(`ALTER TABLE automation_repair_jobs
      ALTER COLUMN "sourceCommit" DROP NOT NULL,
      ADD COLUMN "sourceMode" varchar(32) NOT NULL DEFAULT 'execution_commit',
      ADD COLUMN "executionCommit" varchar(200),
      ADD COLUMN "publicationStatus" varchar(32) NOT NULL DEFAULT 'off',
      ADD COLUMN "publicationError" text,
      ADD COLUMN "pullRequestUrl" text,
      ADD COLUMN "publicationCommit" varchar(200),
      ADD COLUMN "publicationLeaseToken" varchar(64),
      ADD COLUMN "publicationLeaseExpiresAt" timestamp`);
    await q.query(`UPDATE automation_repair_jobs SET "executionCommit"="sourceCommit"`);
    await q.query(`CREATE INDEX "IDX_automation_repair_publication" ON automation_repair_jobs ("publicationStatus", "createdAt")`);
  }
  async down(q: QueryRunner): Promise<void> {
    // A rollback cannot discard unresolved latest-branch jobs or invent their SHA.
    const unresolved = await q.query(`SELECT id FROM automation_repair_jobs WHERE "sourceCommit" IS NULL LIMIT 1`);
    if (unresolved.length) throw new Error('Resolve or remove jobs without a pinned commit before reverting repair configuration');
    await q.query(`ALTER TABLE automation_repair_jobs ALTER COLUMN "sourceCommit" SET NOT NULL`);
    await q.query(`DROP INDEX IF EXISTS "IDX_automation_repair_publication"`);
    await q.query(`ALTER TABLE automation_repair_jobs
      DROP COLUMN "sourceMode", DROP COLUMN "executionCommit", DROP COLUMN "publicationStatus",
      DROP COLUMN "publicationError", DROP COLUMN "pullRequestUrl", DROP COLUMN "publicationCommit",
      DROP COLUMN "publicationLeaseToken", DROP COLUMN "publicationLeaseExpiresAt"`);
    await q.query(`DROP TABLE automation_repair_workers`);
    await q.query(`DROP TABLE automation_repair_settings`);
  }
}
