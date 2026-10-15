import { MigrationInterface, QueryRunner } from 'typeorm';
export class RepairDecisionsAndReviews1791980000000
  implements MigrationInterface
{
  async up(r: QueryRunner): Promise<void> {
    await r.query('ALTER TABLE test_runs ADD COLUMN "repairContext" jsonb');
    for (const table of [
      'automation_repair_jobs',
      'automation_repair_attempts',
    ])
      await r.query(
        `ALTER TABLE ${table} ADD COLUMN "decisionContext" jsonb, ADD COLUMN revision jsonb`,
      );
    await r.query(
      'ALTER TABLE automation_repair_jobs ADD COLUMN "publicationBlocked" boolean NOT NULL DEFAULT false, ADD COLUMN "parentJobId" integer REFERENCES automation_repair_jobs(id) ON DELETE SET NULL',
    );
    await r.query(
      'ALTER TABLE automation_repair_attempts ADD COLUMN "publicationCommit" varchar',
    );
    await r.query(
      `CREATE TABLE automation_repair_reviews (id serial PRIMARY KEY, "jobId" integer NOT NULL REFERENCES automation_repair_jobs(id) ON DELETE CASCADE, "attemptNumber" integer NOT NULL, "patchDigest" varchar NOT NULL, "publicationCommit" varchar, "userId" integer NOT NULL REFERENCES users(id), verdict varchar NOT NULL, explanation text NOT NULL, "itemIds" jsonb NOT NULL, validation varchar NOT NULL DEFAULT 'not_run', "validationNote" text NOT NULL DEFAULT '', "createdAt" timestamptz NOT NULL DEFAULT now())`,
    );
    await r.query(
      `CREATE TABLE automation_repair_expectations (id serial PRIMARY KEY, "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE, "testRunId" integer NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE, "jobId" integer NOT NULL REFERENCES automation_repair_jobs(id) ON DELETE CASCADE, "userId" integer NOT NULL REFERENCES users(id), repository varchar NOT NULL, "refId" varchar NOT NULL, "contextRevision" varchar NOT NULL, "caseHash" varchar NOT NULL, source jsonb NOT NULL, reusable boolean NOT NULL DEFAULT false, "createdAt" timestamptz NOT NULL DEFAULT now())`,
    );
    await r.query(
      `UPDATE automation_repair_jobs SET "publicationStatus"='off', "publicationError"='Fresh evidence-based triage is required before publishing legacy proposals' WHERE "publicationStatus" IN ('pending','publishing') AND COALESCE(triage->>'protocolVersion','') <> '2'`,
    );
    await r.query('CREATE INDEX ON automation_repair_reviews ("jobId", id)');
    await r.query(
      'CREATE INDEX ON automation_repair_expectations ("testRunId", "refId", "contextRevision")',
    );
  }
  async down(r: QueryRunner): Promise<void> {
    await r.query(
      'DROP TABLE automation_repair_expectations, automation_repair_reviews',
    );
    await r.query(
      'ALTER TABLE automation_repair_attempts DROP COLUMN "publicationCommit"',
    );
    await r.query(
      'ALTER TABLE automation_repair_jobs DROP COLUMN "publicationBlocked", DROP COLUMN "parentJobId"',
    );
    for (const table of [
      'automation_repair_jobs',
      'automation_repair_attempts',
    ])
      await r.query(
        `ALTER TABLE ${table} DROP COLUMN "decisionContext", DROP COLUMN revision`,
      );
    await r.query('ALTER TABLE test_runs DROP COLUMN "repairContext"');
  }
}
