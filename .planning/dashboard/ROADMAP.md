# Dashboard Feature — Implementation Roadmap

## Overview
Implement a REST-first customizable dashboard for Testsaurus, phase by phase.

## Phases

| Phase | Name | Status |
|-------|------|--------|
| 1 | Shared Types & Database Entities | 📋 Planned |
| 2 | Metric Registry & Stub Handlers | 📋 Planned |
| 3 | REST API Endpoints | 📋 Planned |
| 4 | Frontend Dashboard | 📋 Planned |
| 5 | Tests | 📋 Planned |

## Phase 1 — Shared Types & Database Entities
**File:** `.planning/dashboard/01-PHASE.md`

- `shared/types/dashboard.ts` — all shared types
- `shared/types/index.ts` — export dashboard types
- `backend/src/dashboard/dashboard.entity.ts` — TypeORM entity
- `backend/src/dashboard/dashboard-widget.entity.ts` — TypeORM entity
- `backend/src/database/migrations/<ts>-AddDashboards.ts` — migration
- `backend/src/dashboard/dashboard.module.ts` — minimal module
- `backend/src/app.module.ts` — import DashboardModule

## Phase 2 — Metric Registry & Stub Handlers
**File:** `.planning/dashboard/02-PHASE.md`

- `backend/src/dashboard/types.ts` — handler types
- `backend/src/dashboard/stubs.ts` — 7 stable stub generators
- `backend/src/dashboard/metricRegistry.ts` — registry map + helpers
- `backend/src/dashboard/widgetCatalog.ts` — widget catalog static data

## Phase 3 — REST API Endpoints
**File:** `.planning/dashboard/03-PHASE.md`

- `backend/src/dashboard/dashboard.service.ts` — all service logic
- `backend/src/dashboard/dashboard.controller.ts` — 5 endpoints
- `backend/src/dashboard/dto/` — Zod/class-validator DTOs
- `backend/src/dashboard/dashboard.module.ts` — full module (controller + service)
- `backend/src/common/decorators/current-user.decorator.ts` — if needed

## Phase 4 — Frontend Dashboard
**File:** `.planning/dashboard/04-PHASE.md`

- `frontend/src/features/dashboard/types.ts`
- `frontend/src/features/dashboard/widgetRegistry.ts`
- `frontend/src/features/dashboard/hooks/useDashboard.ts`
- `frontend/src/features/dashboard/hooks/useWidgetData.ts`
- `frontend/src/features/dashboard/components/DashboardPage.tsx`
- `frontend/src/features/dashboard/components/DashboardGrid.tsx`
- `frontend/src/features/dashboard/components/WidgetShell.tsx`
- `frontend/src/features/dashboard/components/WidgetPicker.tsx`
- `frontend/src/features/dashboard/components/WidgetConfigPanel.tsx`
- `frontend/src/features/dashboard/components/widgets/MetricCardWidget.tsx`
- `frontend/src/features/dashboard/components/widgets/DonutChartWidget.tsx`
- `frontend/src/features/dashboard/components/widgets/BarChartWidget.tsx`
- `frontend/src/features/dashboard/components/widgets/TableWidget.tsx`
- `frontend/src/app/dashboard/page.tsx`
- Install: `react-grid-layout @types/react-grid-layout`

## Phase 5 — Tests
**File:** `.planning/dashboard/05-PHASE.md`

- `backend/src/dashboard/dashboard.service.spec.ts` — 6 test suites

## Execution Order
Execute phases in numerical order. Each phase is independent of the next (interfaces are stable), but each phase builds on the previous.

After all phases complete, run:
```bash
npm run typecheck --workspace=backend
npm run typecheck --workspace=frontend
npm run test --workspace=backend
```