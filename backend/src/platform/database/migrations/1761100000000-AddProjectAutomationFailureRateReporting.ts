import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectAutomationFailureRateReporting1761100000000 implements MigrationInterface {
  name = 'AddProjectAutomationFailureRateReporting1761100000000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "project_dashboard_automation_test_runs" ("projectId" integer NOT NULL, "testRunId" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_project_dashboard_automation_test_runs" PRIMARY KEY ("projectId", "testRunId"), CONSTRAINT "FK_dashboard_automation_runs_project" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE, CONSTRAINT "FK_dashboard_automation_runs_test_run" FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE)`);
    await queryRunner.query(`CREATE INDEX "IDX_dashboard_automation_runs_test_run" ON "project_dashboard_automation_test_runs" ("testRunId")`);
    await queryRunner.query(`CREATE TABLE "project_automation_reporting_settings" ("projectId" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_project_automation_reporting_settings" PRIMARY KEY ("projectId"), CONSTRAINT "FK_automation_reporting_settings_project" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE)`);
    await queryRunner.query(`CREATE TABLE "project_automation_failure_rate_snapshots" ("id" SERIAL NOT NULL, "projectId" integer NOT NULL, "selectedRunCount" integer NOT NULL, "contributingRunCount" integer NOT NULL, "executedCount" integer NOT NULL, "failedCount" integer NOT NULL, "errorCount" integer NOT NULL, "failureRate" numeric(7,4), "calculatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_project_automation_failure_rate_snapshots" PRIMARY KEY ("id"), CONSTRAINT "FK_automation_failure_snapshots_project" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE)`);
    await queryRunner.query(`CREATE INDEX "IDX_automation_failure_snapshots_project_calculated" ON "project_automation_failure_rate_snapshots" ("projectId", "calculatedAt")`);
    await queryRunner.query(`CREATE TABLE "project_automation_failure_rate_snapshot_sources" ("id" SERIAL NOT NULL, "snapshotId" integer NOT NULL, "testRunId" integer NOT NULL, "testRunName" character varying NOT NULL, "executionId" integer NOT NULL, "executionIndex" integer NOT NULL, "finishedAt" TIMESTAMP NOT NULL, "executedCount" integer NOT NULL, "failedCount" integer NOT NULL, "errorCount" integer NOT NULL, "failureRate" numeric(7,4) NOT NULL, CONSTRAINT "PK_project_automation_failure_rate_snapshot_sources" PRIMARY KEY ("id"), CONSTRAINT "FK_automation_failure_snapshot_sources_snapshot" FOREIGN KEY ("snapshotId") REFERENCES "project_automation_failure_rate_snapshots"("id") ON DELETE CASCADE)`);
    await queryRunner.query(`CREATE INDEX "IDX_automation_failure_snapshot_sources_snapshot" ON "project_automation_failure_rate_snapshot_sources" ("snapshotId")`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "project_automation_failure_rate_snapshot_sources"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_automation_failure_rate_snapshots"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_automation_reporting_settings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_dashboard_automation_test_runs"`);
  }
}
