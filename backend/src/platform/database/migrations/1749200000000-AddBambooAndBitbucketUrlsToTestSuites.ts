import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBambooAndBitbucketUrlsToTestSuites1749200000000 implements MigrationInterface {
  name = 'AddBambooAndBitbucketUrlsToTestSuites1749200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "bambooPlanUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "bambooBuildUrl" character varying`);
    await queryRunner.query(`ALTER TABLE "test_suites" ADD COLUMN IF NOT EXISTS "bitbucketUrl" character varying`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "bitbucketUrl"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "bambooBuildUrl"`);
    await queryRunner.query(`ALTER TABLE "test_suites" DROP COLUMN IF EXISTS "bambooPlanUrl"`);
  }
}
