import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIngestDiagnostics1791700000002 implements MigrationInterface {
  name = 'AddIngestDiagnostics1791700000002';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_ingests" ADD COLUMN IF NOT EXISTS "diagnostics" jsonb`);
    await queryRunner.query(`ALTER TABLE "test_run_executions" ADD COLUMN IF NOT EXISTS "ingestDiagnostics" jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_run_executions" DROP COLUMN IF EXISTS "ingestDiagnostics"`);
    await queryRunner.query(`ALTER TABLE "test_run_ingests" DROP COLUMN IF EXISTS "diagnostics"`);
  }
}
