# Codebase Structure

**Analysis Date:** 2026-04-09

## Directory Layout

```
testsaurus/                         # Monorepo root (npm workspaces + Turbo)
├── backend/                        # NestJS 11 API
│   ├── src/                        # All application source
│   │   ├── main.ts                 # Bootstrap entry point
│   │   ├── app.module.ts           # Root module — registers all feature modules
│   │   ├── app.controller.ts       # Health/root endpoints
│   │   ├── common/                 # Cross-cutting infrastructure
│   │   ├── database/               # TypeORM config + migrations
│   │   └── <module>/               # One directory per domain module
│   └── test/                       # Integration/e2e tests (separate from src)
├── frontend/                       # Next.js 15 + React 19
│   └── src/
│       ├── app/                    # App Router pages and layouts
│       ├── components/             # All React components
│       ├── lib/                    # Utilities, API client, auth helpers
│       ├── store/                  # Zustand global state
│       └── types/                  # Re-exports from @testsaurus/shared
├── shared/                         # @testsaurus/shared package
│   └── src/
│       └── index.ts                # All shared TypeScript types
├── docs/                           # Markdown documentation
├── docs-site/                      # Docusaurus documentation app
├── conf/                           # Nginx configuration
│   └── nginx/                      # Server config files
├── db/                             # Database scripts/seeds (currently empty)
├── quality-assurance/              # QA assets (currently empty)
├── docker-compose.yml              # Full-stack container setup
├── turbo.json                      # Turbo pipeline config
└── package.json                    # Root workspace manifest
```

## Backend Module Layout

Each domain module under `backend/src/<module>/` follows this structure:

```
<module>/
├── <module>.module.ts        # NestJS module — imports, providers, exports
├── <module>.controller.ts    # HTTP handlers
├── <module>.service.ts       # Business logic
├── <entity>.entity.ts        # TypeORM entity (if module owns DB tables)
└── dto/                      # Request/response DTO classes
```

### Backend Modules

| Directory | Purpose | Key Files |
|---|---|---|
| `src/ai-chat/` | AI conversation sessions | `ai-chat.service.ts`, `ai-chat-session.entity.ts`, `prompt-composer.service.ts` |
| `src/ai-generation/` | AI test case generation from Jira/AC text | `ai-generation.service.ts` |
| `src/audit-log/` | Audit trail events | `audit-log.entity.ts` |
| `src/common/` | Guards, decorators, interceptors, filters | See below |
| `src/cucumber-import/` | Bulk Gherkin import from Cucumber | `cucumber-import.service.ts` |
| `src/database/` | TypeORM config + migrations | `database.module.ts`, `migrations/` |
| `src/embedding/` | Vector DB, semantic search, Gherkin parsing | `embedding.service.ts`, `semantic-search.service.ts`, `gherkin-parser.ts` |
| `src/folders/` | Folder tree management | `folder.entity.ts` |
| `src/generation-profiles/` | AI generation configuration profiles | — |
| `src/jira/` | Jira Cloud + Data Center integration | `jira.service.ts` |
| `src/metadata/` | TestCase metadata key/value pairs | `dto/` only — entity lives in `test-cases/` |
| `src/product-knowledge/` | Confluence-sourced knowledge base | — |
| `src/projects/` | Project CRUD + stats | `project.entity.ts` |
| `src/roles/` | RBAC roles with scopes | — |
| `src/storage/` | S3/MinIO presigned URLs + streaming | `storage.service.ts` |
| `src/tags/` | Tag management | — |
| `src/test-cases/` | Test case CRUD, search, metadata, tags | `test-case.entity.ts`, `test-case-metadata.entity.ts` |
| `src/test-runs/` | Test run execution and items | `test-run.entity.ts`, `test-run-item.entity.ts`, `test-run-artifact.entity.ts` |
| `src/users/` | User sync, project membership, Jira/Confluence credentials | `user.entity.ts`, `project-member.entity.ts` |

### Backend Common Directory

`backend/src/common/` contains all cross-cutting infrastructure — never domain logic.

```
common/
├── decorators/
│   ├── allow-new-user.decorator.ts   # @AllowNewUser() — first-time Auth0 sync
│   ├── require-scope.decorator.ts    # @RequireScope(Scope.X) — authorization
│   └── skip-auth.decorator.ts        # @SkipAuth() — public endpoints
├── dto/
│   └── pagination.dto.ts             # Shared pagination query params
├── filters/
│   └── http-exception.filter.ts      # Global exception → consistent error shape
├── guards/
│   ├── auth.guard.ts                 # JWT Auth0 guard (global)
│   ├── guards.module.ts              # Guard providers module
│   ├── jwt.strategy.ts               # Passport JWT strategy
│   ├── project-scope.guard.ts        # Scope-based authorization per project
│   └── super-admin.guard.ts          # Super-admin access guard
└── interceptors/
    └── transform.interceptor.ts      # Wraps all responses in { data, meta }
```

## Frontend Directory Layout

```
frontend/src/
├── app/                              # Next.js App Router
│   ├── layout.tsx                    # Root layout (Auth0, UserProvider, UserGate)
│   ├── page.tsx                      # Root redirect
│   ├── GlobalModals.tsx              # Central modal registry
│   ├── globals.css                   # Global Tailwind base
│   ├── admin/
│   │   ├── roles/                    # Role management pages
│   │   └── users/                    # User management pages
│   ├── projects/
│   │   ├── new/                      # Create project page
│   │   └── [projectId]/
│   │       ├── page.tsx              # Project dashboard
│   │       ├── test-cases/           # Test case list + detail
│   │       │   ├── page.tsx
│   │       │   ├── new/
│   │       │   └── [testCaseId]/
│   │       │       └── edit/
│   │       ├── test-runs/            # Test run execution
│   │       │   ├── new/
│   │       │   └── [runId]/
│   │       │       └── test-cases/[testCaseId]/
│   │       ├── folders/
│   │       │   └── [folderId]/       # Folder detail view
│   │       ├── embedded-scenarios/   # AI-generated scenarios
│   │       │   ├── new/
│   │       │   └── [id]/edit/
│   │       ├── knowledge/            # Confluence knowledge base
│   │       │   └── [id]/
│   │       ├── generation-profiles/  # AI profile management
│   │       ├── cucumber-import/      # Bulk Gherkin import
│   │       ├── members/              # Project membership
│   │       └── settings/             # Project settings (Jira/Confluence)
│   └── settings/                     # User/global settings
├── components/
│   ├── ai/                           # AI assistant panel + modals
│   ├── editor/                       # GherkinEditor (SSR-disabled)
│   ├── embedded-scenarios/           # EmbeddedScenarioForm
│   ├── folders/                      # FolderDetail, FolderForm, MoveToFolderModal
│   ├── layout/                       # Sidebar, TopBar, TabBar, SplitViewPanel, ContentArea
│   ├── projects/                     # ProjectDashboard, ProjectForm, ProjectMembersSettings
│   ├── providers/                    # UserGate, UserProvider
│   ├── search/                       # SearchDialog
│   ├── settings/                     # JiraSettingsForm, ConfluenceSettingsForm
│   ├── test-cases/                   # TestCaseList, TestCaseDetail, TestCaseForm, ProjectTree, MetadataEditor
│   ├── test-runs/                    # TestRunList, TestRunDetail, TestCaseSelector, TestRunForm, JiraCommentModal
│   └── ui/                           # Design system primitives
├── lib/
│   ├── api/
│   │   ├── client.ts                 # Base fetch wrapper (api.get/post/patch/delete/put)
│   │   ├── ai-chat.ts
│   │   ├── ai-generation.ts
│   │   ├── audit-logs.ts
│   │   ├── cucumber-import.ts
│   │   ├── folders.ts
│   │   ├── generation-profiles.ts
│   │   ├── product-knowledge.ts
│   │   ├── projects.ts
│   │   ├── roles.ts
│   │   ├── tags.ts
│   │   ├── test-cases.ts
│   │   ├── test-runs.ts
│   │   └── users.ts
│   └── auth0.ts                      # Auth0 helpers
├── store/
│   └── index.ts                      # Zustand store (all global state + actions)
└── types/
    └── index.ts                      # Re-exports from @testsaurus/shared
```

### Frontend UI Primitives (`components/ui/`)

```
Badge.tsx          # Status/label badges
Button.tsx         # Primary button (supports asChild + Link)
ConfirmDialog.tsx  # Destructive action confirmation
DarkModeToggle.tsx # Theme toggle
Dialog.tsx         # Base dialog primitive
EmptyState.tsx     # Zero-result placeholder
Input.tsx          # Form text input
Label.tsx          # Form label
Modal.tsx          # General-purpose modal wrapper
Select.tsx         # Dropdown select
Separator.tsx      # Horizontal divider
Spinner.tsx        # Loading indicator
TagSelector.tsx    # Multi-tag picker
```

## Key File Locations

**Entry Points:**
- `backend/src/main.ts` — NestJS bootstrap, global pipes/filters/interceptors
- `backend/src/app.module.ts` — Root module, registers all feature modules
- `frontend/src/app/layout.tsx` — Root Next.js layout, Auth0 + providers
- `frontend/src/app/GlobalModals.tsx` — All modals registered here

**Configuration:**
- `turbo.json` — Turbo pipeline (dev/build/test tasks)
- `package.json` (root) — Workspace members, shared scripts
- `backend/src/database/database.module.ts` — TypeORM entity registry + connection
- `frontend/src/store/index.ts` — All Zustand state shape and actions
- `docker-compose.yml` — Container orchestration (postgres, backend, frontend, docs-site)

**Core Backend Logic:**
- `backend/src/common/guards/project-scope.guard.ts` — Scope enforcement (resolves project from `params.projectId` first)
- `backend/src/common/interceptors/transform.interceptor.ts` — Response shape `{ data, meta }`
- `backend/src/common/filters/http-exception.filter.ts` — Error response normalization
- `backend/src/embedding/gherkin-parser.ts` — Gherkin parsing for vector indexing

**Core Frontend Logic:**
- `frontend/src/lib/api/client.ts` — All HTTP calls go through here; handles 401 redirect
- `frontend/src/store/index.ts` — Global state (project, modals, tabs, split view, user)
- `frontend/src/types/index.ts` — Single import point for all shared types

**Shared Types:**
- `shared/src/index.ts` — Canonical type definitions; imported as `@/types` in frontend

**Testing:**
- `backend/test/folders/` — `folders.controller.spec.ts`, `folders.service.spec.ts`
- `backend/test/generation-profiles/` — `generation-profiles.controller.spec.ts`, `generation-profiles.service.spec.ts`

## Naming Conventions

**Backend Files:**
- Entities: `<name>.entity.ts` (e.g., `test-case.entity.ts`)
- Controllers: `<module>.controller.ts`
- Services: `<module>.service.ts`
- Modules: `<module>.module.ts`
- DTOs: `create-<name>.dto.ts`, `update-<name>.dto.ts` inside `dto/`
- Directories: kebab-case (e.g., `test-cases/`, `ai-generation/`)

**Frontend Files:**
- Components: PascalCase (e.g., `TestCaseDetail.tsx`)
- API modules: kebab-case matching backend domain (e.g., `test-cases.ts`)
- Pages: `page.tsx` inside route directory

## Where to Add New Code

**New Backend Module:**
1. Create `backend/src/<name>/` with `<name>.module.ts`, `<name>.service.ts`, `<name>.controller.ts`, `dto/`
2. Add module to imports in `backend/src/app.module.ts`
3. If new entities: add to `entities[]` in `backend/src/database/database.module.ts`
4. For external HTTP: use native `fetch()` with `ConfigService` (see `backend/src/jira/jira.service.ts`)

**New Frontend Page:**
- Add route directory under `frontend/src/app/projects/[projectId]/<feature>/page.tsx`
- Co-locate page-specific layout in same directory if needed

**New Frontend Component:**
- Domain component: `frontend/src/components/<domain>/<ComponentName>.tsx`
- Reusable UI primitive: `frontend/src/components/ui/<Name>.tsx`

**New API Client Module:**
- Create `frontend/src/lib/api/<domain>.ts`
- Export a named object (e.g., `export const fooApi = { list, create, ... }`)
- All methods call through `api.get/post/patch/delete/put` from `client.ts`

**New Modal:**
1. Create component (typically in relevant `components/<domain>/` directory)
2. Register in `frontend/src/app/GlobalModals.tsx`
3. Add modal name to the `activeModal` union type in `frontend/src/store/index.ts`
4. Trigger via `openModal('modal-name', payload)` from Zustand store

**New Shared Type:**
- Add to `shared/src/index.ts`
- Available in frontend as `import type { X } from '@/types'`

**New Database Migration:**
- Add to `backend/src/database/migrations/`

**New Backend Test:**
- Add to `backend/test/<module>/` following the pattern `<module>.controller.spec.ts` / `<module>.service.spec.ts`

## Special Directories

**`backend/src/common/`:**
- Purpose: Infrastructure-only — guards, decorators, interceptors, filters, shared DTOs
- No domain logic lives here

**`backend/src/database/migrations/`:**
- Purpose: TypeORM migration files
- Generated: Yes (via TypeORM CLI)
- Committed: Yes

**`shared/`:**
- Purpose: `@testsaurus/shared` workspace package — types consumed by both backend and frontend
- Contains a single `src/index.ts` barrel file

**`conf/nginx/`:**
- Purpose: Nginx reverse proxy configs for production deployments
- Contains per-host config files

**`.planning/codebase/`:**
- Purpose: AI-generated codebase analysis documents for GSD commands
- Generated: Yes
- Committed: Yes

---

*Structure analysis: 2026-04-09*
