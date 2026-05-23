import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDashboards1751000000000 implements MigrationInterface {
  name = 'AddDashboards1751000000000';

  public async up(qr: QueryRunner): Promise<void> {
    await qr.query(`
      CREATE TABLE "dashboards" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "name" text NOT NULL,
        "is_default" boolean DEFAULT false,
        "created_at" timestamp DEFAULT now(),
        "updated_at" timestamp DEFAULT now()
      );
      CREATE INDEX "idx_dashboards_user_id" ON "dashboards" ("user_id");

      CREATE TABLE "dashboard_widgets" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "dashboard_id" uuid NOT NULL REFERENCES "dashboards"("id") ON DELETE CASCADE,
        "widget_type" text NOT NULL,
        "title" text NOT NULL,
        "config" jsonb NOT NULL DEFAULT '{}',
        "layout" jsonb NOT NULL,
        "enabled" boolean DEFAULT true,
        "created_at" timestamp DEFAULT now(),
        "updated_at" timestamp DEFAULT now()
      );
      CREATE INDEX "idx_dashboard_widgets_dashboard_id" ON "dashboard_widgets" ("dashboard_id");
    `);
  }

  public async down(qr: QueryRunner): Promise<void> {
    await qr.query(`DROP TABLE IF EXISTS "dashboard_widgets"; DROP TABLE IF EXISTS "dashboards";`);
  }
}
