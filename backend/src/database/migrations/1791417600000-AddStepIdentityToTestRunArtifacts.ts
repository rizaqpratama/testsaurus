import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStepIdentityToTestRunArtifacts1791417600000 implements MigrationInterface {
  name = 'AddStepIdentityToTestRunArtifacts1791417600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "test_run_artifacts" ADD "stepKey" text');
    await queryRunner.query('ALTER TABLE "test_run_artifacts" ADD "stepIdentityCount" integer');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "test_run_artifacts" DROP COLUMN "stepIdentityCount"');
    await queryRunner.query('ALTER TABLE "test_run_artifacts" DROP COLUMN "stepKey"');
  }
}
