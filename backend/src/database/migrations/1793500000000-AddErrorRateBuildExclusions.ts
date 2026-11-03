import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddErrorRateBuildExclusions1793500000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE automation_build_exclusions (
      id serial PRIMARY KEY, "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      "testRunId" integer NOT NULL, "executionId" integer NOT NULL,
      "testRunName" text NOT NULL, "executionIndex" integer NOT NULL,
      excluded boolean NOT NULL, reason varchar(1000) NOT NULL,
      "actorId" integer NOT NULL, "actorName" text NOT NULL,
      "changedAt" timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query('CREATE INDEX ON automation_build_exclusions ("projectId", "executionId", id DESC)');
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE automation_build_exclusions');
  }
}
