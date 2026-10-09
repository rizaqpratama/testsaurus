import { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexTestCaseHealthEvidence1761600000000 implements MigrationInterface {
  name = 'IndexTestCaseHealthEvidence1761600000000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "IDX_health_finished_executions" ON "test_run_executions" ("finishedAt" DESC, "id" DESC) WHERE "status" IN ('completed', 'failed') AND "finishedAt" IS NOT NULL`);
    await queryRunner.query(`CREATE INDEX "IDX_health_project_auto_cases" ON "test_cases" ("projectId", "id") WHERE "automationTestCoverage" = 'auto' AND "status" = 'active' AND "isEmbedded" = false`);
    await queryRunner.query(`CREATE INDEX "IDX_health_case_ref_items" ON "test_run_items" ("testCaseId", "tcRefId", "testRunExecutionId") WHERE "tcRefId" IS NOT NULL`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "IDX_health_case_ref_items"');
    await queryRunner.query('DROP INDEX "IDX_health_project_auto_cases"');
    await queryRunner.query('DROP INDEX "IDX_health_finished_executions"');
  }
}
