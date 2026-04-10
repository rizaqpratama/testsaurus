# Architecture

**Analysis Date:** 2026-04-09

## Pattern Overview

**Overall:** Turbo monorepo with a layered NestJS backend and Next.js App Router frontend, sharing types via an internal package.

**Key Characteristics:**
- Backend follows NestJS module pattern: each domain has its own `module / controller / service / entity / dto` bundle
- Frontend uses client-component-first pages that fetch data through typed API modules, with Zustand for cross-component state
- Shared types in `shared/` are the single source of truth for entities — both backend entities and frontend API responses depend on them
- Authorization is two-layered: JWT validation (`AuthGuard`) then scope-based project membership (`ProjectScopeGuard`)
- All HTTP responses are normalized to `{ data, meta }` by a global `TransformInterceptor`; errors are normalized to `{ error: { statusCode, message, path, timestamp } }` by `HttpExceptionFilter`

## Layers

**Shared Types:**
- Purpose: Define entity interfaces and response shapes used by both backend and frontend
- Location: `shared/src/index.ts`
- Contains: `Project`, `Folder`, `TestCase`, `TestRun`, `TestRunItem`, `Tag`, `MetadataItem`, `ApiResponse<T>`, `PaginatedResponse<T>`, enums
- Depends on: nothing
- Used by: backend entities (import type unions), frontend types alias (`@/types`)

**Backend — Infrastructure:**
- Purpose: Database connection, global middleware, guards, interceptors, filters
- Location: `backend/src/database/`, `backend/src/common/`
- Contains: TypeORM setup, `TransformInterceptor`, `HttpExceptionFilter`, `AuthGuard`, `ProjectScopeGuard`, decorators
- Depends on: NestJS, TypeORM, Passport-JWT, `@nestjs/cache-manager`
- Used by: all backend domain modules

**Backend — Domain Modules:**
- Purpose: Business logic for each domain area, exposed as REST endpoints
- Location: `backend/src/<module>/` (e.g., `test-cases/`, `folders/`, `projects/`, `test-runs/`, `users/`, `tags/`, `embedding/`, `ai-generation/`, `ai-chat/`, `jira/`, `product-knowledge/`, `generation-profiles/`, `audit-log/`, `storage/`, `roles/`, `cucumber-import/`)
- Contains: `*.controller.ts`, `*.service.ts`, `*.module.ts`, `*.entity.ts`, `dto/*.dto.ts`
- Depends on: TypeORM repositories, `ConfigService`, `AuditLogService`, `EmbeddingService`, `@nestjs/cache-manager`
- Used by: `AppModule` (all registered in `backend/src/app.module.ts`)

**Backend — Entry Point:**
- Purpose: Bootstrap NestJS app, register global pipes/interceptors/filters, configure Swagger
- Location: `backend/src/main.ts`
- Contains: global prefix `/api/v1`, CORS config, `ValidationPipe`, `TransformInterceptor`, `HttpExceptionFilter`, SwaggerModule setup

**Frontend — API Layer:**
- Purpose: Typed wrappers around backend HTTP endpoints
- Location: `frontend/src/lib/api/client.ts`, `frontend/src/lib/api/*.ts`
- Contains: `api.get/post/patch/put/delete` primitives; one domain-scoped object per file (e.g., `testCasesApi`, `foldersApi`)
- Depends on: `fetch`, Auth0 access token injected via `setAccessToken()`
- Used by: page components and UI components that need server data

**Frontend — State Layer:**
- Purpose: Cross-component application state, persisted to localStorage
- Location: `frontend/src/store/index.ts`
- Contains: `useAppStore` (Zustand + persist middleware) — active project/folder, modal registry, tabs, split view, user identity, scopes
- Depends on: `zustand`, `zustand/middleware` (persist)
- Used by: layout components, modal system, page components

**Frontend — Page Layer:**
- Purpose: Next.js App Router route segments; own data fetching and page-level state
- Location: `frontend/src/app/**`
- Contains: `page.tsx` (route leaf), `layout.tsx` (shell + auth bootstrap)
- Depends on: API layer, store, UI components
- Used by: Next.js routing

**Frontend — Component Layer:**
- Purpose: Reusable UI — primitives (`components/ui/`), layout (`components/layout/`), domain components per feature
- Location: `frontend/src/components/`
- Contains: `ui/` (Button, Modal, Spinner, EmptyState, Badge, ConfirmDialog), `layout/` (Sidebar, TopBar, TabBar, ContentArea), feature folders (`test-cases/`, `folders/`, `test-runs/`, `ai/`, `editor/`, `projects/`, `embedded-scenarios/`, `search/`, `settings/`, `providers/`)
- Depends on: store, API layer, `lucide-react`, Tailwind CSS + CVA
- Used by: page layer

## Data Flow

**Authenticated API Request:**

1. Next.js `RootLayout` (`frontend/src/app/layout.tsx`) obtains Auth0 access token server-side via `auth0.getAccessToken()`
2. `UserProvider` client component receives `accessToken` prop, calls `setAccessToken()` on `lib/api/client.ts`, then POSTs to `/users/sync` to hydrate backend user record
3. `UserGate` blocks page rendering until Zustand `userReady` flag is set true by `setCurrentUser()`
4. Page component calls domain API module (e.g., `testCasesApi.listByProject()`) which calls `api.get()` with Bearer header
5. Backend `AuthGuard` validates JWT, resolves `User` entity from DB, attaches to `req.user`
6. `ProjectScopeGuard` (via `@RequireScope`) resolves project from route params and checks user role scopes
7. Controller delegates to Service, which calls TypeORM repositories and optionally `AuditLogService`, `EmbeddingService`
8. `TransformInterceptor` wraps the return value in `{ data, meta: { timestamp } }`
9. Frontend `api.get()` returns the typed response; page updates local state

**Modal Flow:**

1. Component calls `useAppStore().openModal('modal-name', payload)`
2. `GlobalModals` (`frontend/src/app/GlobalModals.tsx`) observes `activeModal` and renders the matching modal component
3. On success, modal calls `closeModal()` and optionally `refreshProjects()` / `router.refresh()`

**State Management:**
- Zustand store (`frontend/src/store/index.ts`) is the single client-side state container
- `activeProjectId`, `activeFolderId`, `currentProjectScopes`, `tabs`, `splitView`, `currentUser` are the primary slices
- `projectsVersion` and `foldersVersion` are counter-based refresh triggers
- Zustand `persist` middleware saves `activeProjectId`, `sidebarCollapsed`, `tabs`, `activeTabId` to `localStorage` under key `testsaurus-ui`

## Key Abstractions

**`@RequireScope(scope, entityType?)` Decorator:**
- Purpose: Attach `ProjectScopeGuard` to a route handler with a specific scope requirement
- Examples: `backend/src/common/decorators/require-scope.decorator.ts`
- Pattern: `applyDecorators(SetMetadata(...), UseGuards(ProjectScopeGuard))` — one line on any controller method

**`TransformInterceptor`:**
- Purpose: Normalize all controller return values to `{ data, meta: { timestamp } }` shape
- Examples: `backend/src/common/interceptors/transform.interceptor.ts`
- Pattern: Global — registered once in `main.ts`, applies to all routes

**`AuditLogService`:**
- Purpose: Fire-and-forget audit trail for create/update/delete mutations
- Examples: `backend/src/audit-log/audit-log.service.ts`
- Pattern: Services inject it as `@Optional()` and call `auditLog?.log(entityType, entityId, projectId, action, actor, diff)`. Failures are silently swallowed.

**Domain API Module (frontend):**
- Purpose: Typed HTTP client per domain, prevents ad-hoc fetch calls in components
- Examples: `frontend/src/lib/api/test-cases.ts`, `frontend/src/lib/api/folders.ts`
- Pattern: Export a single named object (e.g., `testCasesApi`) with methods that call `api.get/post/patch/put/delete` and carry full TypeScript generics

**`useAppStore`:**
- Purpose: Central Zustand store that replaces prop-drilling and React context for UI state
- Examples: `frontend/src/store/index.ts`
- Pattern: All components call `useAppStore((s) => s.field)` for selective subscription; mutations via action functions

## Entry Points

**Backend Bootstrap:**
- Location: `backend/src/main.ts`
- Triggers: `node dist/main.js` or `ts-node src/main.ts`
- Responsibilities: Create NestJS app, configure global prefix, CORS, pipes, interceptors, filters, Swagger; listen on `PORT` (default 3001)

**Backend Module Root:**
- Location: `backend/src/app.module.ts`
- Triggers: Imported by `main.ts`
- Responsibilities: Assemble all domain modules, register global `ConfigModule` and `CacheModule`

**Frontend Root Layout:**
- Location: `frontend/src/app/layout.tsx`
- Triggers: Every page render
- Responsibilities: Obtain Auth0 session server-side, inject access token to `UserProvider`, render shell (Sidebar, TopBar, TabBar, ContentArea), mount `GlobalModals`, `AiAssistantPanelLoader`, `Toaster`

**Frontend Page:**
- Location: `frontend/src/app/projects/[projectId]/*/page.tsx`
- Triggers: Next.js App Router segment match
- Responsibilities: Fetch domain data via API layer, render domain UI components

## Error Handling

**Strategy:** Centralized at framework layer — domain services throw NestJS `HttpException` subclasses; `HttpExceptionFilter` normalizes to `{ error: { statusCode, message, path, timestamp } }`.

**Patterns:**
- Backend: `throw new NotFoundException(...)`, `throw new ForbiddenException(...)`, `throw new ConflictException(...)` — all caught by `HttpExceptionFilter`
- Frontend: `api.*` methods throw `ApiError(status, message)` on non-2xx; components wrap in `try/catch` with local error state displayed as `bg-destructive/10 border-destructive/30 text-destructive` banner
- Audit log failures: silently swallowed in `AuditLogService.log()` so audit never breaks the main flow
- 401 from API: frontend `client.ts` redirects to `/auth/logout`

## Cross-Cutting Concerns

**Logging:** `Logger` from `@nestjs/common` used per-service (e.g., `EmbeddingService`). SQL queries logged via custom `QueryLogger` in non-production environments (`backend/src/database/query.logger.ts`).

**Validation:** Global `ValidationPipe` with `whitelist: true, transform: true` in `main.ts`. DTOs use `class-validator` decorators.

**Authentication:** Auth0 JWT validated by `AuthGuard` (Passport `jwt` strategy in `backend/src/common/guards/jwt.strategy.ts`). Public endpoints use `@SkipAuth()` decorator. First-sync endpoint uses `@AllowNewUser()`.

**Authorization:** `ProjectScopeGuard` via `@RequireScope(Scope.X)` decorator — resolves project from `params.projectId`, then `params.folderId` (DB lookup), then entity lookup by `params.id`/`params.testCaseId` using `entityType`.

**Caching:** `@nestjs/cache-manager` (in-memory) used in `UsersService`, `AuditLogService`, `TestCasesService`, `EmbeddingService` for read-heavy lookups with TTLs ranging from 2 minutes to 1 hour.

**Shared Types:** `@testsaurus/shared` (`shared/src/index.ts`) is the authoritative source for entity interfaces and response shapes. Backend entities import enum types from it; frontend imports all types via the `@/types` alias which re-exports from `@testsaurus/shared`.

---

*Architecture analysis: 2026-04-09*
