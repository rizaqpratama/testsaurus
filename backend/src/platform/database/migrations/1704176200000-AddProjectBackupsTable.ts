import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectBackupsTable1704176200000 implements MigrationInterface {
  name = 'AddProjectBackupsTable1704176200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "project_backups" (
        "id" SERIAL NOT NULL,
        "projectId" integer NOT NULL,
        "trigger" character varying(20) NOT NULL,
        "status" character varying(20) NOT NULL,
        "filename" character varying NOT NULL,
        "storageKey" text,
        "sizeBytes" integer,
        "checksumSha256" character varying(64),
        "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        "errorSummary" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_backups_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'FK_project_backups_projectId_projects_id'
        ) THEN
          ALTER TABLE "project_backups"
          ADD CONSTRAINT "FK_project_backups_projectId_projects_id"
          FOREIGN KEY ("projectId")
          REFERENCES "projects"("id")
          ON DELETE CASCADE
          ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_project_backups_projectId"
      ON "project_backups" ("projectId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_project_backups_projectId_createdAt"
      ON "project_backups" ("projectId", "createdAt")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_project_backups_projectId_trigger_status_completedAt"
      ON "project_backups" ("projectId", "trigger", "status", "completedAt")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_project_backups_projectId_trigger_status_completedAt"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_project_backups_projectId_createdAt"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_project_backups_projectId"
    `);
    await queryRunner.query(`
      ALTER TABLE "project_backups"
      DROP CONSTRAINT IF EXISTS "FK_project_backups_projectId_projects_id"
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS "project_backups"
    `);
  }
}
