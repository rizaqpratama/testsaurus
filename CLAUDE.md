# Testsaurus — Claude Code Guide

Testsaurus is a Turbo-based monorepo for Gherkin test management, manual test execution, AI generation, and product knowledge retrieval.

## Current Platform State

| Area | Current state |
|---|---|
| Monorepo | npm workspaces + Turbo |
| Node | 24+ |
| Backend | NestJS 11 |
| Frontend | Next.js 15 + React 19 |
| Shared package | `@testsaurus/shared` in `shared/` |
| Docs | markdown in `docs/`, Docusaurus app in `docs-site/` |

## Commands

```bash
npm run dev
npm run build
npm run test

npm run dev:backend
npm run dev:frontend
npm run dev:docs
```

## Known Current Gaps

These are tracked in the active GSD plan — Phase 1 (Foundation Stability) addresses all four before new feature work begins.

| # | Gap | Plan |
|---|-----|------|
| 1 | Frontend production build fails on `export *` type re-export from `@testsaurus/shared` | `01-01` |
| 2 | TypeORM `synchronize:true` is a production footgun — no migration path | `01-02` |
| 3 | `@testsaurus/shared` packaging is unreliable for backend build/test | `01-03` |
| 4 | No rate limiting on AI generation and chat endpoints | `01-04` |

Frontend tests are still a placeholder. Frontend linting is not fully configured.

## Backend Summary

- API base: `/api/v1`
- Swagger: `/api/docs`
- Response shape: `{ data, meta }` — applied globally by `TransformInterceptor` in `common/interceptors/`
- Global validation/interceptor/filter stack is enabled
- Auth: JWT (Auth0). Guard lives in `common/guards/auth.guard.ts`. Use `@SkipAuth()` for public endpoints, `@AllowNewUser()` for first-time sync.
- `ProjectScopeGuard` enforces scope-based authorization — decorates handlers with `@RequireScope(Scope.X)`. **The guard resolves project from `params.projectId` first**, then `params.folderId` (DB lookup), then `params.id`/`params.testCaseId`. If the route uses a different param name than `projectId`, the guard will fail with 403.

### Backend Modules (all in `src/`)

| Module | Purpose |
|---|---|
| `users/` | User sync, project membership, Jira/Confluence credentials |
| `projects/` | Project CRUD + stats dashboard |
| `folders/` | Folder tree management |
| `test-cases/` | Test case CRUD, search, metadata, tags |
| `test-runs/` | Test run execution, items, artifacts, Jira posting |
| `tags/` | Tag management |
| `roles/` | RBAC roles with scopes |
| `embedding/` | Vector DB, semantic search, Gherkin parser |
| `jira/` | Jira Cloud + Data Center integration (fetch tickets, post comments, upload) |
| `ai-generation/` | AI test case generation from Jira/AC text |
| `ai-chat/` | AI conversation sessions |
| `generation-profiles/` | AI generation configuration profiles |
| `product-knowledge/` | Confluence-sourced knowledge base |
| `storage/` | S3/MinIO file storage (presigned URLs, streaming) |
| `audit-log/` | Audit trail |

### Key Entities

- **TestCase**: `id, refId, title, content (Gherkin), folderId, projectId, status (draft/active/deprecated), priority (low/medium/high/critical), isEmbedded, metadata[], tags[]`
- **Folder**: `id, name, description, background, projectId, parentId, position, children[]`
- **TestCaseMetadata**: `id, testCaseId, key, value` — unique per `(testCaseId, key)`
- **Tag**: `id, name, projectId, color`
- **TestRun**: `id, name, description, status (not_started/in_progress/completed), projectId, items[]`
- **TestRunItem**: `id, testRunId, testCaseId, executionStatus, assignedTo, notes, stepStatuses (JSON), jiraTicketId`

### Scopes Enum (`common/scopes.ts`)

`READ/WRITE/DELETE_TEST_CASES`, `READ/WRITE/DELETE_FOLDERS`, `READ/WRITE/DELETE/EXECUTE_TEST_RUNS`, `READ/WRITE/DELETE_TAGS`, `READ/WRITE/DELETE_EMBEDDED_SCENARIOS`

### CreateTestCaseDto

```ts
{ title, content?, status?, priority?, metadata?: {key,value}[], tagIds?: number[], isEmbedded? }
```

`TestCasesService.create(folderId, dto, actor)` — `TestCasesModule` exports `TestCasesService`.

### Adding a New Module (pattern)

1. Create `src/<name>/<name>.service.ts`, `.controller.ts`, `.module.ts`, `dto/`
2. Register in `src/app.module.ts` imports
3. For entities: add to the `entities[]` array in `src/database/database.module.ts`
4. For external HTTP: use native `fetch()` + `ConfigService` injection (see `jira/jira.service.ts`)
5. No new DB entities = no `database.module.ts` change needed

---

## Frontend Summary

- Auth0 session handling lives in middleware and app layout
- `UserProvider` syncs the Auth0 user to the backend
- `UserGate` blocks app rendering until sync completes
- Zustand store includes project state, modal state, tabs, and split view — `store/index.ts`
- `GherkinEditor` must stay SSR-disabled

### Frontend Directory Structure (`src/`)

```
app/                    # Next.js App Router pages
  projects/[projectId]/
    test-cases/         # TestCase list + tree
    test-runs/          # Test execution
    folders/            # Folder detail
    embedded-scenarios/ # AI-generated scenarios
    knowledge/          # Confluence knowledge base
    generation-profiles/
    members/
  admin/roles|users/
  settings/
components/
  ui/                   # Button, Modal, Dialog, Badge, Input, Spinner, EmptyState, ConfirmDialog
  layout/               # Sidebar, TopBar, TabBar, SplitViewPanel
  test-cases/           # TestCaseList, TestCaseDetail, TestCaseForm, ProjectTree, MetadataEditor
  test-runs/            # TestRunList, TestRunDetail, TestCaseSelector, JiraCommentModal
  folders/              # FolderForm, MoveToFolderModal
  ai/                   # GenerateFromJiraModal (3-step flow), AiAssistantPanel
  editor/               # GherkinEditor (SSR-disabled)
lib/
  api/client.ts         # Base fetch wrapper — api.get/post/patch/delete/put
  api/*.ts              # One module per domain (projects, test-cases, folders, etc.)
  auth0.ts
store/index.ts          # Zustand store (see below)
types/index.ts          # Re-exports everything from @testsaurus/shared
```

### API Client Pattern

`lib/api/client.ts` exposes `api.get<T>(path)`, `api.post<T>(path, body)`, etc. All return typed promises. On 401 → redirects to `/auth/logout`.

Each domain gets its own file (`lib/api/projects.ts`, etc.) exporting an object:
```ts
export const xyzApi = {
  list: () => api.get<ApiResponse<Xyz[]>>('/xyz'),
  create: (body) => api.post<ApiResponse<Xyz>>('/xyz', body),
  ...
}
```

### Modal System

Centralized in `app/GlobalModals.tsx`. Triggered via Zustand:
```ts
const { openModal, closeModal } = useAppStore();
openModal('create-project');                    // no payload
openModal('move-item', { itemType, itemId });   // with payload
```
Modal types registered in `AppState.activeModal` union in `store/index.ts`.

Multi-step modal pattern: `GenerateFromJiraModal.tsx` — `step: 'source' | 'review' | 'done'`, accumulate state across steps, batch-create on confirm.

### Zustand Store (`store/index.ts`)

Key state: `activeProjectId`, `activeFolderId`, `activeModal`, `modalPayload`, `currentUser`, `userReady`, `currentProjectScopes`, `tabs`, `splitView`, `projectsVersion` (increment to trigger project list refresh).

Key actions: `openModal`, `closeModal`, `refreshProjects`, `setCurrentUser`, `setCurrentProjectScopes`, `openTab`, `openSplitView`.

### Design System

Full spec: `docs/frontend/design-system.md`. Key rules for quick reference:

- Styling: Tailwind CSS + CVA. `cn()` from `@/lib/utils`. No CSS modules.
- Colors: semantic tokens only (`bg-primary`, `text-muted-foreground`, `border-border`). No raw `gray-*` in new code.
- Components: `Modal` for simple dialogs, `ConfirmDialog` for destructive confirms, `EmptyState` for zero-result states, `Spinner` for loading. All from `@/components/ui/`.
- Form pattern: validate → `setLoading(true)` → try/catch/finally. Error banner: `bg-destructive/10 border-destructive/30 text-destructive`.
- Icons: `lucide-react` only. `Button asChild` + `<Link>` for navigation buttons.
- Dark mode: semantic tokens handle it automatically; `dark:` prefix only for manual overrides.
- `GherkinEditor` MUST always be `dynamic(..., { ssr: false })`.
- All modals: centralized in `app/GlobalModals.tsx` via `openModal('name', payload)`.

### Shared Types (`@testsaurus/shared` → `shared/src/index.ts`)

Exports: `Project`, `Folder`, `Tag`, `MetadataItem`, `TestCase`, `TestCaseStatus`, `TestCasePriority`, `TestRun`, `TestRunItem`, `TestRunArtifact`, `ExecutionStatus`, `StepStatus`, `ProjectStats`, `ApiResponse<T>`, `PaginatedResponse<T>`.

Available in frontend as `import type { X } from '@/types'`.

---

## Infrastructure Notes

Current `docker-compose.yml`:

- runs `postgres`, `backend`, `frontend`, and `docs-site`
- uses PostgreSQL host port `5433`
- depends on external network `minio_minionetwork`
- bakes `NEXT_PUBLIC_API_URL` into the frontend build
