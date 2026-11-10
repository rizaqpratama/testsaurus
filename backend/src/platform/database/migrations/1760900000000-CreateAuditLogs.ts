import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLogs1760900000000 implements MigrationInterface {
  name = 'CreateAuditLogs1760900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "audit_logs" (
        "id" SERIAL NOT NULL,
        "entityType" character varying NOT NULL,
        "entityId" integer NOT NULL,
        "projectId" integer NOT NULL,
        "action" character varying NOT NULL,
        "actorId" integer,
        "actorSub" character varying(512),
        "diff" jsonb NOT NULL DEFAULT '{}',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_projectId_createdAt"
      ON "audit_logs" ("projectId", "createdAt")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_entity"
      ON "audit_logs" ("entityType", "entityId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_audit_logs_actorId"
      ON "audit_logs" ("actorId")
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_audit_logs_actorId_users_id'
        ) THEN
          ALTER TABLE "audit_logs"
          ADD CONSTRAINT "FK_audit_logs_actorId_users_id"
          FOREIGN KEY ("actorId")
          REFERENCES "users"("id")
          ON DELETE SET NULL
          ON UPDATE NO ACTION;
        END IF;
      END $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      DROP CONSTRAINT IF EXISTS "FK_audit_logs_actorId_users_id"
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_audit_logs_actorId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_audit_logs_entity"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_audit_logs_projectId_createdAt"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_logs"`);
  }
}
