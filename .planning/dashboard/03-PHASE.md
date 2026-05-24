# Phase 3: REST API Endpoints

## Goal
Implement 5 NestJS REST endpoints for dashboard CRUD and widget data batch fetch.

## Steps

### 3.1 Dashboard Service
**File:** `backend/src/dashboard/dashboard.service.ts`

Key methods:

**`getOrCreateDefaultDashboard(userId: string): Promise<Dashboard>`**
- Query for existing default dashboard: `dashboardRepo.findOne({ where: { userId, isDefault: true }, relations: ['widgets'] })`
- If none, call `createDefaultDashboard(userId)` and save
- Strip TypeORM entity metadata before returning — return plain object matching `Dashboard` shared type

**`createDefaultDashboard(userId: string): Dashboard`**
Creates a new Dashboard entity with these 7 default widgets (12-column grid, `y` positions as per default layout spec):

```ts
[
  { title: 'Total Test Cases',         widgetType: 'metric_card', metric: 'test_case_count',                    layout: { i: 'w1', x: 0, y: 0, w: 3, h: 2 } },
  { title: 'Automation Coverage',      widgetType: 'donut_chart', metric: 'automation_status_distribution',      layout: { i: 'w2', x: 3, y: 0, w: 3, h: 3 } },
  { title: 'Unmaintained Test Cases',  widgetType: 'metric_card', metric: 'unmaintained_test_case_count',       layout: { i: 'w3', x: 6, y: 0, w: 3, h: 2 } },
  { title: 'Coverage Gaps',            widgetType: 'metric_card', metric: 'coverage_gap_count',                 layout: { i: 'w4', x: 9, y: 0, w: 3, h: 2 } },
  { title: 'Test Cases by Module',    widgetType: 'bar_chart',   metric: 'test_cases_by_module',               layout: { i: 'w5', x: 0, y: 3, w: 6, h: 4 } },
  { title: 'Upcoming Sprint Impact',   widgetType: 'table',      metric: 'upcoming_sprint_impact',              layout: { i: 'w6', x: 6, y: 3, w: 6, h: 4 } },
  { title: 'Top Failed Search Queries',widgetType: 'table',      metric: 'top_failed_search_queries',           layout: { i: 'w7', x: 0, y: 7, w: 6, h: 4 } },
]
```

**`updateDashboard(userId: string, dto: PutDashboardRequest): Promise<Dashboard>`**
- Validate dashboardId belongs to userId — throw 404 if not found or not owned
- For each widget in `dto.widgets`:
  - Validate widget type is in `WidgetType`
  - Validate metric key is in `MetricKey`
  - Validate widget type is allowed for metric via `isWidgetTypeAllowed()`
- Upsert widgets: delete removed ones, insert/update current set
- Return updated dashboard with widgets

**`fetchWidgetData(userId: string, widgets: GetWidgetDataRequest['widgets']): GetWidgetDataResponse`**
- Iterate over widgets array
- For each widget, call `metricRegistry[metric].handler(ctx, { widgetType, filters })`
- Catch errors per-widget: set `errors[widgetId] = error.message`, leave `results[widgetId]` undefined
- Return `{ results, errors }` — partial results acceptable

**`resetDashboard(userId: string): Promise<Dashboard>`**
- Find existing default dashboard, delete all its widgets
- Recreate default widgets (same as `createDefaultDashboard` but upserted to existing dashboard record)

### 3.2 DTOs
**File:** `backend/src/dashboard/dto/*.ts`

- `get-dashboard.dto.ts` — empty query DTO
- `put-dashboard.dto.ts` — `PutDashboardRequest` with Zod/nestjs class-validator validation:
  - `dashboardId: string` (uuid)
  - `widgets: Array<{ id?: string, title: string, widgetType: WidgetType, config: DashboardWidgetConfig, layout: DashboardLayoutItem, enabled: boolean }>`
- `get-widget-data.dto.ts` — `GetWidgetDataRequest`
- `reset-dashboard.dto.ts` — empty body DTO

### 3.3 Controller
**File:** `backend/src/dashboard/dashboard.controller.ts`

Attach `@Controller('dashboard')` with route prefix `/api/v1/dashboard` (already set globally).

```ts
@Get()
async getDashboard(@CurrentUser() user: AuthUser): Promise<GetDashboardResponse>

@Put()
async putDashboard(@CurrentUser() user: AuthUser, @Body() dto: PutDashboardDto): Promise<PutDashboardResponse>

@Post('widgets/data')
async getWidgetData(@CurrentUser() user: AuthUser, @Body() dto: GetWidgetDataDto): Promise<GetWidgetDataResponse>

@Get('widget-catalog')
async getWidgetCatalog(): Promise<GetWidgetCatalogResponse>

@Post('reset')
async resetDashboard(@CurrentUser() user: AuthUser): Promise<GetDashboardResponse>
```

**Auth:** Use `@CurrentUser()` decorator extracted from JWT bearer token (same pattern as existing controllers). Do NOT accept `userId` from client.

**Existing pattern reference:** Look at `backend/src/projects/projects.controller.ts` for `@CurrentUser()` usage and return envelope format `{ data, meta }` with `TransformInterceptor`.

### 3.4 Module Update
**File:** `backend/src/dashboard/dashboard.module.ts`

Full module:

```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Dashboard } from './dashboard.entity';
import { DashboardWidget } from './dashboard-widget.entity';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [TypeOrmModule.forFeature([Dashboard, DashboardWidget])],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
```

Import `DashboardModule` in `AppModule`.

### 3.5 CurrentUser Decorator
**File:** `backend/src/common/decorators/current-user.decorator.ts`

If it doesn't already exist, create `@CurrentUser()` decorator that reads `req.user` (set by existing `AuthGuard`).

Look at how other controllers access the authenticated user — likely they use `req.user` directly. Follow the same pattern.

## Verification
- [ ] `GET /api/v1/dashboard` — returns dashboard for authenticated user, creates default if none
- [ ] `PUT /api/v1/dashboard` — rejects dashboards owned by other users (403)
- [ ] `POST /api/v1/dashboard/widgets/data` — partial results when one metric errors
- [ ] `GET /api/v1/dashboard/widget-catalog` — returns all 7 widgets in 5 categories
- [ ] `POST /api/v1/dashboard/reset` — resets only current user's dashboard
- [ ] All responses use existing `{ data, meta }` envelope or direct dashboard object
- [ ] `npx tsc --noEmit` passes in `backend/`