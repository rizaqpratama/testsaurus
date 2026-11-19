import { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateDashboards1761400000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE dashboards (
      id SERIAL PRIMARY KEY, "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      "ownerUserId" integer REFERENCES users(id) ON DELETE CASCADE,
      kind varchar NOT NULL, name varchar(80) NOT NULL, "normalizedName" varchar(80) NOT NULL,
      "schemaVersion" integer NOT NULL DEFAULT 1, revision integer NOT NULL DEFAULT 1,
      widgets jsonb NOT NULL DEFAULT '[]', "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now(),
      CHECK ((kind = 'project_default' AND "ownerUserId" IS NULL) OR (kind = 'personal' AND "ownerUserId" IS NOT NULL)))`);
    await q.query(
      `CREATE UNIQUE INDEX dashboard_default_unique ON dashboards ("projectId") WHERE kind = 'project_default'`,
    );
    await q.query(
      `CREATE UNIQUE INDEX dashboard_personal_name_unique ON dashboards ("projectId", "ownerUserId", "normalizedName") WHERE kind = 'personal'`,
    );
    await q.query(`CREATE TABLE dashboard_preferences (
      "projectId" integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      "userId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      "dashboardId" integer REFERENCES dashboards(id) ON DELETE SET NULL,
      PRIMARY KEY ("projectId", "userId"))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE dashboard_preferences');
    await q.query('DROP TABLE dashboards');
  }
}
