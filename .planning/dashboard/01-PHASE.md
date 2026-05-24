# Phase 1: Shared Types & Database Entities

## Goal
Establish the type and data layer foundation for the dashboard feature.

## Steps

### 1.1 Shared Dashboard Types
**File:** `shared/types/dashboard.ts`

Create all shared TypeScript types exported from `shared/types/index.ts`:

```ts
// Widget layout (react-grid-layout compatible)
export type DashboardLayoutItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

// Widget config with filters
export type DashboardWidgetConfig = {
  metric: MetricKey;
  filters?: {
    projectId?: string;
    moduleId?: string;
    tags?: string[];
    ownerId?: string;
    teamId?: string;
    dateRange?: { from?: string; to?: string };
  };
};

// Widget type enum
export type WidgetType = "metric_card" | "donut_chart" | "bar_chart" | "table";

// Metric key enum
export type MetricKey =
  | "test_case_count"
  | "automation_status_distribution"
  | "unmaintained_test_case_count"
  | "coverage_gap_count"
  | "test_cases_by_module"
  | "upcoming_sprint_impact"
  | "top_failed_search_queries";

// Full widget
export type DashboardWidget = {
  id: string;
  dashboardId: string;
  widgetType: WidgetType;
  title: string;
  config: DashboardWidgetConfig;
  layout: DashboardLayoutItem;
  enabled: boolean;
};

// Full dashboard
export type Dashboard = {
  id: string;
  name: string;
  isDefault: boolean;
  widgets: DashboardWidget[];
};

// Widget data response types
export type ChartSegment = { label: string; value: number };

export type MetricCardData = {
  type: "metric_card";
  value: number;
  label?: string;
  trend?: { direction: "up" | "down" | "flat"; percentage?: number };
};

export type DonutChartData = {
  type: "donut_chart";
  segments: ChartSegment[];
};

export type BarChartData = {
  type: "bar_chart";
  categories: ChartSegment[];
};

export type TableData = {
  type: "table";
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, unknown>>;
};

export type WidgetData = MetricCardData | DonutChartData | BarChartData | TableData;

// API request/response types
export type GetDashboardResponse = { dashboard: Dashboard };

export type PutDashboardRequest = {
  dashboardId: string;
  widgets: Array<{
    id: string;
    title: string;
    widgetType: WidgetType;
    config: DashboardWidgetConfig;
    layout: DashboardLayoutItem;
    enabled: boolean;
  }>;
};

export type PutDashboardResponse = { dashboard: Dashboard };

export type GetWidgetDataRequest = {
  widgets: Array<{
    id: string;
    widgetType: WidgetType;
    config: DashboardWidgetConfig;
  }>;
};

export type GetWidgetDataResponse = {
  results: Record<string, WidgetData>;
  errors?: Record<string, string>;
};

export type GetWidgetCatalogResponse = {
  categories: Array<{
    key: string;
    label: string;
    widgets: Array<{
      metric: MetricKey;
      defaultTitle: string;
      widgetType: WidgetType;
      defaultSize: { w: number; h: number };
      supportedWidgetTypes: WidgetType[];
    }>;
  }>;
};
```

**Export from `shared/types/index.ts`** — add dashboard types export.

### 1.2 TypeORM Entities
**File:** `backend/src/dashboard/dashboard.entity.ts`

```ts
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { DashboardWidget as DashboardWidgetEntity } from './dashboard-widget.entity';

@Entity('dashboards')
export class Dashboard {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column()
  name: string;

  @Column({ name: 'is_default', default: false })
  isDefault: boolean;

  @OneToMany(() => DashboardWidgetEntity, (w) => w.dashboard, { cascade: true })
  widgets: DashboardWidgetEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
```

**File:** `backend/src/dashboard/dashboard-widget.entity.ts`

```ts
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { Dashboard } from './dashboard.entity';

@Entity('dashboard_widgets')
export class DashboardWidget {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'dashboard_id' })
  dashboardId: string;

  @ManyToOne(() => Dashboard, (d) => d.widgets, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_id' })
  dashboard: Dashboard;

  @Column({ name: 'widget_type' })
  widgetType: string;

  @Column()
  title: string;

  @Column({ type: 'jsonb', default: '{}' })
  config: Record<string, unknown>;

  @Column({ type: 'jsonb' })
  layout: Record<string, unknown>;

  @Column({ default: true })
  enabled: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
```

### 1.3 Migration
**File:** `backend/src/database/migrations/<timestamp>-AddDashboards.ts`

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDashboards1748000000000 implements MigrationInterface {
  name = 'AddDashboards1748000000000';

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
```

### 1.4 Dashboard Module Bootstrap
**File:** `backend/src/dashboard/dashboard.module.ts`

Create a minimal NestJS module that imports TypeORM for the dashboard entities. The service and controller will be added in later phases.

```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Dashboard } from './dashboard.entity';
import { DashboardWidget } from './dashboard-widget.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Dashboard, DashboardWidget])],
  exports: [TypeOrmModule],
})
export class DashboardModule {}
```

Add `DashboardModule` to `backend/src/app.module.ts` imports.

## Verification
- [ ] `npx tsc --noEmit` passes in `backend/` and `shared/`
- [ ] Migration file is picked up by TypeORM on next `npm run dev:backend`