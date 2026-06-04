# Testsaurus — Claude Code Guide

> For project basics (stack, commands, auth, design system, infra), see **`AGENTS.md`** first. This file is a **deep-dive addendum** for Claude Code only.

---

## Backend Deep-Dive

### Auth & Authorization

- Auth: JWT (Auth0). Guard lives in `common/guards/auth.guard.ts`. Use `@SkipAuth()` for public endpoints, `@AllowNewUser()` for first-time sync.
- `ProjectScopeGuard` enforces scope-based authorization — decorates handlers with `@RequireScope(Scope.X)`. **The guard resolves project from `params.projectId` first**, then `params.folderId` (DB lookup), then `params.id`/`params.testCaseId`. If the route uses a different param name than `projectId`, the guard will fail with 403.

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

## Frontend Deep-Dive

### Directory Structure (`src/`)

```
app/                    # Next.js App Router pages
  projects/[projectId]/
    test-cases/         # TestCase list + tree
    test-runs/          # Test execution
    folders/            # Folder detail
    embedded-scenarios/ # AI-generated scenarios
    knowledge/          # Confluence knowledge base
    generation-profiles/
    cucumber-import/    # Cucumber user migration UI
    members/
  admin/roles|users|prompts/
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

### Shared Types (`@testsaurus/shared` → `shared/src/index.ts`)

Exports: `Project`, `Folder`, `Tag`, `MetadataItem`, `TestCase`, `TestCaseStatus`, `TestCasePriority`, `TestRun`, `TestRunItem`, `TestRunArtifact`, `ExecutionStatus`, `StepStatus`, `ProjectStats`, `ApiResponse<T>`, `PaginatedResponse<T>`.

Available in frontend as `import type { X } from '@/types'`.

### Additional Frontend Dependencies

- **UI primitives**: `@base-ui/react`, `radix-ui`
- **Styling**: `tailwind-merge`, `clsx`, `class-variance-authority`, `@tailwindcss/typography`
- **Code editor**: CodeMirror 6 (`@codemirror/*`)
- **Markdown**: `react-markdown`, `remark-gfm`
- **Analytics**: `posthog-js`
- **S3/file handling**: `jszip`
- **Icons**: `lucide-react`
- **shadcn v4**: managed via `shadcn` CLI
