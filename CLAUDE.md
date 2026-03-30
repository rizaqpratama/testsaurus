# Testsaurus — Claude Code Guide

Web-based test case management tool. NestJS backend + Next.js frontend, PostgreSQL database.

---

## Project Structure

```
testsaurus/
├── backend/          # NestJS API (port 3001)
├── frontend/         # Next.js 15 App Router (port 3000)
├── package.json      # Root workspace (npm workspaces)
└── CLAUDE.md
```

---

## Running the Project

```bash
# Both services together (recommended)
npm run dev

# Individually
npm run dev:backend
npm run dev:frontend
```

Backend: `http://localhost:3001/api/v1`
Frontend: `http://localhost:3000`

---

## Tech Stack

### Backend (`backend/`)
| Concern | Library |
|---|---|
| Framework | NestJS 10 |
| ORM | TypeORM 0.3 |
| Database | PostgreSQL + pgvector extension |
| Validation | class-validator + class-transformer |
| Config | @nestjs/config |
| AI | @google/genai (Gemini embedding + generation) |
| File storage | S3-compatible (MinIO in dev) via custom StorageService |
| PDF parsing | pdf-parse |

### Frontend (`frontend/`)
| Concern | Library |
|---|---|
| Framework | Next.js 15 (App Router) |
| Styling | Tailwind CSS |
| State | Zustand (`src/store/index.ts`) |
| Editor | CodeMirror 6 (Gherkin syntax) |
| HTTP | Custom fetch wrapper (`src/lib/api/client.ts`) |

---

## Backend Architecture

### API prefix
All routes: `/api/v1/...`

### Global setup (main.ts)
- `ValidationPipe` — whitelist, transform enabled
- `TransformInterceptor` — wraps all responses in `{ data, meta: { timestamp } }`
- `HttpExceptionFilter` — standardized error shape
- CORS — allows `http://localhost:3000` (override via `FRONTEND_URL` env var)

### Modules & Endpoints

**Projects** — `src/projects/`
```
GET    /api/v1/projects
POST   /api/v1/projects
GET    /api/v1/projects/:id
GET    /api/v1/projects/:id/stats        # dashboard stats
PATCH  /api/v1/projects/:id
DELETE /api/v1/projects/:id
```

**Folders** — `src/folders/`
```
GET    /api/v1/projects/:projectId/folders       # returns full tree
POST   /api/v1/projects/:projectId/folders
PATCH  /api/v1/projects/:projectId/folders/:id
DELETE /api/v1/projects/:projectId/folders/:id
```

**Test Cases** — `src/test-cases/`
```
GET    /api/v1/test-cases                              # search across all (q, projectId, folderId, status, priority, tags)
GET    /api/v1/projects/:projectId/test-cases          # list by project
GET    /api/v1/folders/:folderId/test-cases            # list by folder
POST   /api/v1/folders/:folderId/test-cases            # create (folder required)
GET    /api/v1/test-cases/:id
PATCH  /api/v1/test-cases/:id
DELETE /api/v1/test-cases/:id
GET    /api/v1/test-cases/:id/metadata
PUT    /api/v1/test-cases/:id/metadata                 # upsert all metadata
DELETE /api/v1/test-cases/:id/metadata/:key
POST   /api/v1/test-cases/:testCaseId/tags/:tagId
DELETE /api/v1/test-cases/:testCaseId/tags/:tagId
GET    /api/v1/test-cases/:id/similar                  # semantic similarity search
POST   /api/v1/projects/:projectId/test-cases/search-semantic  # semantic search by text
POST   /api/v1/projects/:projectId/test-cases/reembed  # re-embed all TCs in project (SuperAdmin)
GET    /api/v1/projects/:projectId/steps               # all unique step lines for autocomplete
```

**Embedded Scenarios** — part of `src/test-cases/`
```
GET    /api/v1/projects/:projectId/embedded-scenarios  # list embedded scenarios
POST   /api/v1/projects/:projectId/embedded-scenarios  # create embedded scenario
```
Embedded scenarios are `TestCase` rows with `isEmbedded = true`. They are excluded from semantic similarity checks.

**Tags** — `src/tags/`
```
GET    /api/v1/projects/:projectId/tags
POST   /api/v1/projects/:projectId/tags
DELETE /api/v1/tags/:id
```

**Test Runs** — `src/test-runs/`
```
GET    /api/v1/projects/:projectId/test-runs          # list runs (newest first)
POST   /api/v1/projects/:projectId/test-runs          # create run (body: name, description?, testCaseIds[])
GET    /api/v1/test-runs/:id                          # get run with items + artifacts
PATCH  /api/v1/test-runs/:id                          # update name/description/status
DELETE /api/v1/test-runs/:id                          # delete run (cascade)
PATCH  /api/v1/test-run-items/:id                     # update executionStatus/assignedTo/notes/stepStatuses
POST   /api/v1/test-run-items/:id/artifacts           # upload file (multipart, field: "file", optional: stepIndex)
DELETE /api/v1/test-run-artifacts/:id                 # delete artifact + file from storage
```

**Users & Members** — `src/users/`
```
POST   /api/v1/users/sync                             # upsert user from auth token (called on login)
GET    /api/v1/users                                  # list all users (SuperAdmin)
PATCH  /api/v1/users/:id/super-admin                  # toggle superAdmin flag (SuperAdmin)
GET    /api/v1/projects/:projectId/members/me         # my roles in this project
GET    /api/v1/projects/:projectId/members            # list project members (SuperAdmin)
POST   /api/v1/projects/:projectId/members            # add member + assign roles (SuperAdmin)
PATCH  /api/v1/projects/:projectId/members/:userId    # update member roles (SuperAdmin)
DELETE /api/v1/projects/:projectId/members/:userId    # remove member (SuperAdmin)
```

**Roles** — `src/roles/`
```
GET    /api/v1/roles
POST   /api/v1/roles
GET    /api/v1/roles/:id
PATCH  /api/v1/roles/:id
DELETE /api/v1/roles/:id
```
Each role has a `scopes: Scope[]` array. Scopes control access at endpoint level via `@RequireScope`.

**Generation Profiles** — `src/generation-profiles/`
```
GET    /api/v1/projects/:projectId/generation-profiles
POST   /api/v1/projects/:projectId/generation-profiles    # body: {name, description?, content}
GET    /api/v1/generation-profiles/:id
PATCH  /api/v1/generation-profiles/:id
DELETE /api/v1/generation-profiles/:id
```
Plain-text writing guidelines injected into the Gemini prompt. Selected per generation request.

**AI Generation** — `src/ai-generation/`
```
GET    /api/v1/projects/:projectId/jira/tickets/:ticketId # fetch Jira ticket metadata
POST   /api/v1/projects/:projectId/ai/generate            # generate from AC text (body: {acText, profileId?})
POST   /api/v1/projects/:projectId/ai/generate-from-jira  # generate from Jira ticket (body: {ticketId, profileId?})
```
Uses Gemini Flash 2.5. Generation pipeline: profile guidelines → product knowledge chunks (RAG) → AC text → existing TC context → Gherkin scenarios JSON.

**Product Knowledge** — `src/product-knowledge/`
```
GET    /api/v1/projects/:projectId/knowledge              # list documents
POST   /api/v1/projects/:projectId/knowledge              # create from text (body: {name, description?, content})
POST   /api/v1/projects/:projectId/knowledge/upload       # upload file (multipart: name, description?, file)
POST   /api/v1/projects/:projectId/knowledge/confluence   # import Confluence page (body: {name, description?, url})
GET    /api/v1/knowledge/:id
PATCH  /api/v1/knowledge/:id                              # update name/description (content only for manual docs)
DELETE /api/v1/knowledge/:id
POST   /api/v1/knowledge/:id/reindex                      # re-chunk and re-embed
```
Documents are chunked (1500 chars, 200 overlap) and embedded via `gemini-embedding-001`. At generation time, top-3 most relevant chunks are retrieved and injected as context (RAG). Uploaded files stored in S3 under `knowledge/` prefix.

---

### Data Model

```
Project
  id, name, slug, description, color

Folder
  id, name, description (markdown), background (Gherkin), projectId, parentId (nullable), position
  → children: Folder[]        (self-referential tree)
  → testCases: TestCase[]
  background: Gherkin text shared as preconditions for all TCs in this folder (Cucumber Background concept)

TestCase
  id, refId (TC-N), title, content (Gherkin text), folderId, projectId
  status: 'draft' | 'active' | 'deprecated'
  priority: 'low' | 'medium' | 'high' | 'critical'
  isEmbedded: boolean  — true for Embedded Scenarios (excluded from similarity search)
  → metadata: TestCaseMetadata[]   (key-value pairs, unique per testCase)
  → tags: Tag[]                    (many-to-many)

Tag
  id, name, projectId, color

TestRun
  id, name, description, projectId
  status: 'not_started' | 'in_progress' | 'completed'
  → items: TestRunItem[]

TestRunItem
  id, testRunId, testCaseId
  executionStatus: 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other'
  assignedTo (nullable string), notes (nullable text)
  stepStatuses (nullable JSON text): [{ index, status, outlineRow? }]  — per-step execution state
  → artifacts: TestRunArtifact[]

TestRunArtifact
  id, testRunItemId, originalName, storedName, mimeType, size
  stepIndex (nullable int): null = execution-level, N = attached to step N
  Files stored in S3 (or local uploads/ in dev), served at GET /uploads/<storedName>

User
  id, email, name, isSuperAdmin
  → projectMemberships: ProjectMember[]

ProjectMember
  id, projectId, userId
  → roles: Role[]

Role
  id, name, scopes: Scope[]   (enum values, see src/common/scopes.ts)

GenerationProfile
  id, projectId, name, description, content (plain text guidelines)

KnowledgeDocument
  id, projectId, name, description
  sourceType: 'manual' | 'file' | 'confluence'
  sourceUrl (nullable): original filename or Confluence URL
  storedFileKey (nullable): S3 key for uploaded files
  contentLength, chunkCount, indexedAt
  Chunks stored in knowledge_chunks table (raw SQL, pgvector)
```

**pgvector tables** (raw SQL, not TypeORM entities):
- `test_case_embeddings(test_case_id PK, embedding vector(768), embedded_at)` — HNSW index
- `knowledge_chunks(id, document_id FK, chunk_index, content, embedding vector(768))` — HNSW index

### Authorization

- **SuperAdmin** (`User.isSuperAdmin = true`): bypasses all scope checks
- **ProjectScopeGuard**: resolves `projectId` from route params, checks `ProjectMember.roles[].scopes` contains the required scope
- **`@RequireScope(scope, entityType?)`**: decorator applied per endpoint; `entityType` is needed when the param is `:id` of a non-project entity (e.g. `'TestCase'`, `'KnowledgeDocument'`)

### Adding a new backend module
1. `nest g module <name>`, `nest g service <name>`, `nest g controller <name>`
2. Create entity in `src/<name>/<name>.entity.ts` — add to `DatabaseModule` entities array
3. Create DTOs in `src/<name>/dto/`
4. Import module in `app.module.ts`
5. TypeORM `synchronize: true` — schema updates automatically in dev
6. If entity needs scope-guarded routes by `/:id`, add it to `EntityType` union in `src/common/decorators/require-scope.decorator.ts` and add a `case` to `ProjectScopeGuard.resolveByEntityType()`

---

## Frontend Architecture

### Pages (`src/app/`)
```
/                                                           → redirect or home
/projects/[projectId]                                       → ProjectDashboard (stats, charts, recent activity)
/projects/[projectId]/test-cases                            → ProjectTree (hierarchical folder+TC view)
/projects/[projectId]/test-cases/new                        → TestCaseForm (create, supports ?folderId=)
/projects/[projectId]/test-cases/[testCaseId]               → TestCaseDetail (read + delete)
/projects/[projectId]/test-cases/[testCaseId]/edit          → TestCaseForm (edit)
/projects/[projectId]/folders/[folderId]                    → FolderDetail (description, background, subfolders, TCs)
/projects/[projectId]/test-runs                             → test run list
/projects/[projectId]/test-runs/new                         → TestRunForm (create with TC selector)
/projects/[projectId]/test-runs/[runId]                     → TestRunDetail (manual execution view)
/projects/[projectId]/embedded-scenarios                    → list of embedded scenarios
/projects/[projectId]/embedded-scenarios/new                → create embedded scenario
/projects/[projectId]/embedded-scenarios/[id]               → embedded scenario detail
/projects/[projectId]/embedded-scenarios/[id]/edit          → edit embedded scenario
/projects/[projectId]/generation-profiles                   → manage AI generation profiles
/projects/[projectId]/knowledge                             → manage product knowledge documents
/projects/[projectId]/members                               → project members (SuperAdmin only)
```

### Key Components

| Component | Path | Purpose |
|---|---|---|
| `Sidebar` | `layout/Sidebar.tsx` | Project picker dropdown + folder tree nav + all project nav items |
| `TopBar` | `layout/TopBar.tsx` | Search trigger (Cmd+K) + user menu |
| `SearchDialog` | `search/SearchDialog.tsx` | Command-palette search (title, content, refId, folder name) |
| `ProjectDashboard` | `projects/ProjectDashboard.tsx` | Stats cards, TC breakdown, pass rate trend, tag/folder/team charts |
| `ProjectTree` | `test-cases/ProjectTree.tsx` | Main hierarchical folder+TC view |
| `TestCaseForm` | `test-cases/TestCaseForm.tsx` | Create/edit form with inline folder creation |
| `TestCaseDetail` | `test-cases/TestCaseDetail.tsx` | Read-only view; shows inherited Background from folder ancestors |
| `FolderDetail` | `folders/FolderDetail.tsx` | Folder page: description (markdown), background (Gherkin), subfolders, TCs, import .feature button |
| `GherkinEditor` | `editor/GherkinEditor.tsx` | CodeMirror 6, loaded dynamically (no SSR) |
| `MetadataEditor` | `test-cases/MetadataEditor.tsx` | Dynamic key-value pairs |
| `FolderForm` | `folders/FolderForm.tsx` | Create/edit folder modal (name only) |
| `TestRunDetail` | `test-runs/TestRunDetail.tsx` | Manual execution: step-by-step with pass/fail/skip per step, drag-and-drop attachments |
| `GenerateFromJiraModal` | `ai/GenerateFromJiraModal.tsx` | AI test case generation from Jira ticket or raw AC text; profile selector |
| `GlobalModals` | `app/GlobalModals.tsx` | Modal orchestration via Zustand store |

### Gherkin utilities (`src/lib/gherkin.ts`)
| Function | Purpose |
|---|---|
| `parseSteps(content)` | Extract step lines (Given/When/Then/And/But) from Gherkin text |
| `colorizeStep(step)` | Return `{ keyword, colorClass, rest, indent }` for syntax-colored rendering |
| `compileScenarioOutline(content)` | Expand Scenario Outline × Examples into `CompiledScenario[]` |
| `injectTagsIntoContent(content, tags)` | Insert `@tag` line before Scenario in content |
| `parseFeatureFile(text)` | Parse a full `.feature` file into `{ featureTitle, background, scenarios[] }` |

### API Client (`src/lib/api/`)
Typed wrappers around fetch. All return typed responses.
- `projects.ts` — CRUD + `getStats(projectId)`
- `folders.ts` — CRUD + `getTree(projectId)` returning full nested tree
- `test-cases.ts` — CRUD, search, metadata, tags
- `tags.ts` — CRUD per project
- `test-runs.ts` — CRUD, `updateItem`, `uploadArtifact(itemId, file, stepIndex?)`, `deleteArtifact`
- `users.ts` — sync, list, members, `getMyProjectRoles(projectId)`
- `roles.ts` — CRUD
- `ai-generation.ts` — `fetchJiraTicket(projectId, ticketId)`, `generateFromAC`, `generateFromJira`
- `generation-profiles.ts` — CRUD per project
- `product-knowledge.ts` — `list`, `get`, `createText`, `createConfluence`, `uploadFile` (raw fetch FormData), `update`, `delete`, `reindex`

### Global State (Zustand — `src/store/index.ts`)
```ts
activeProjectId: number | null
activeFolderId: number | null
sidebarCollapsed: boolean
activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'search' | 'move-item' | 'generate-from-jira' | null
modalPayload: unknown
projectsVersion: number        // increment to trigger project list refresh
currentUser: User | null
userReady: boolean             // true once /users/sync has completed
currentProjectScopes: Scope[]  // scopes of current user in active project
```

### Scope checking (frontend)
`useHasScope(scope)` from `src/lib/useProjectScope.ts` — returns `true` if the current user has the given scope in the active project, or is a SuperAdmin. Used to conditionally render UI elements.

### API Response shape
All responses are wrapped by `TransformInterceptor`:
```ts
// Single item
{ data: T, meta: { timestamp: string } }

// Paginated list
{ data: T[], meta: { page, limit, total, pages, timestamp } }
```

Use `r.data` to access the payload and `r.meta` for pagination info.

---

## Important Patterns & Gotchas

### Frontend file naming convention
All frontend component files use **PascalCase** (`Button.tsx`, `EmptyState.tsx`). This applies to everything under `src/components/` and `src/app/`. Non-component utility/config files (e.g. `gherkin-lang.ts`) use kebab-case. Next.js route segments (`page.tsx`, `layout.tsx`, `globals.css`) follow Next.js conventions and stay lowercase.

### useSearchParams requires Suspense
Any page/component using `useSearchParams()` **must** be wrapped in `<Suspense>`, otherwise the page loads forever in Next.js App Router.

```tsx
// CORRECT
function Content() {
  const searchParams = useSearchParams(); // inside Suspense child
  ...
}
export default function Page() {
  return <Suspense fallback={<Spinner />}><Content /></Suspense>;
}
```

### GherkinEditor is client-only
Always import with `dynamic(..., { ssr: false })`. Do not import directly — it uses browser-only CodeMirror APIs.

### Folder tree from API
`foldersApi.getTree(projectId)` returns the full nested tree (children pre-populated). No need to build the tree client-side.

### Creating a test case requires a folderId
`POST /folders/:folderId/test-cases` — a folder must exist first. The `TestCaseForm` has inline folder creation for this case. The new test case page also accepts `?folderId=` as a query param for pre-selection.

### Folder Background
`Folder.background` stores Gherkin text representing shared preconditions (Cucumber `Background:` concept). It is:
- Edited inline on `FolderDetail` using `GherkinEditor`
- Displayed in `TestCaseDetail` when an ancestor folder has a background (walks `folder.parent.parent.parent`)
- Displayed in `TestRunDetail` execution view above the scenario steps
- Populated automatically when importing a `.feature` file via the "Import .feature" button on `FolderDetail`

### Search
Global search (`Cmd+K` / `Ctrl+K`) opens `SearchDialog`. The backend matches against `title`, `content`, `refId`, and `folder.name`. The frontend scopes to the active project by default with a toggle to search all projects.

### Test run step tracking
`TestRunItem.stepStatuses` is a JSON string: `StepStatus[]` where `StepStatus = { index, status, outlineRow? }`. `index` is the merged step index (background steps first, then scenario steps). `outlineRow` is set for Scenario Outline rows. The overall `executionStatus` is auto-derived from step statuses when any step is updated.

### Embedded Scenarios
Test cases with `isEmbedded = true` are "embedded scenarios" — reusable Gherkin snippets meant to be embedded in other tests, not executed directly. They are excluded from semantic similarity/duplicate checks (`EmbeddingService.searchByText` and `findSimilar` filter `isEmbedded = false`).

### AI generation flow
1. User opens `GenerateFromJiraModal` and enters a Jira ticket ID or raw AC text
2. Frontend calls `POST /projects/:projectId/ai/generate` or `generate-from-jira`
3. Backend: fetch generation profile → search product knowledge chunks (RAG) → search existing TCs for context → build Gemini prompt → parse JSON response → attach similarity warnings
4. Frontend shows proposed test cases; user selects which to import

### Product Knowledge RAG
`ProductKnowledgeService.searchChunks(projectId, queryText, topK)` embeds the query and returns the most relevant `knowledge_chunks` rows via cosine similarity. Called automatically during generation — no manual selection needed.

### ProjectScopeGuard — resolving projectId
The guard tries params in order: `projectId` → `folderId` (DB lookup) → `id`/`testCaseId`/`itemId` with `entityType` lookup → `id` as direct projectId (no `entityType`). If you add a route using `:id` for a non-project entity, always pass the `entityType` to `@RequireScope`.

### TypeORM synchronize
`synchronize: true` is enabled in dev — adding/changing entities auto-migrates the PostgreSQL schema. Do not use in production; generate migrations instead.

### PostgreSQL permissions (first-time setup)
If you create a new database user and get `permission denied for schema public`, grant permissions:
```sql
GRANT ALL ON SCHEMA public TO <username>;
ALTER DATABASE <dbname> OWNER TO <username>;
```

---

## Environment Variables

### Backend
| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | HTTP port |
| `FRONTEND_URL` | `http://localhost:3000` | CORS allowed origin |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_USERNAME` | `testsaurus_dev` | PostgreSQL user |
| `DB_PASSWORD` | `testsaurus_dev` | PostgreSQL password |
| `DB_NAME` | `testsaurus` | PostgreSQL database name |
| `S3_ENDPOINT` | `http://localhost:9000` | S3/MinIO endpoint |
| `S3_ACCESS_KEY` | — | S3 access key |
| `S3_SECRET_KEY` | — | S3 secret key |
| `S3_BUCKET` | `testsaurus` | S3 bucket name |
| `S3_REGION` | `us-east-1` | S3 region |
| `GOOGLE_API_KEY` | — | Enables semantic embedding (`gemini-embedding-001`) and AI generation (`gemini-3-flash-preview`). Leave empty to disable both. |
| `JIRA_BASE_URL` | — | Jira instance base URL (e.g. `https://your-org.atlassian.net`) |
| `JIRA_USER_EMAIL` | — | Atlassian account email for Jira/Confluence API auth |
| `JIRA_API_TOKEN` | — | Atlassian API token |
| `CONFLUENCE_BASE_URL` | _(falls back to `JIRA_BASE_URL`)_ | Confluence base URL if different from Jira |

### Frontend
| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | Backend base URL |

---

## Debugging Guidelines

When stuck on a bug and cannot pinpoint the cause after a quick look, **stop and ask the user for more information** instead of continuing to explore blindly. Useful things to ask for:
- What network calls are being made (curl from DevTools)
- What the backend logs show
- What the API response looks like

Do not spend multiple rounds of file reads and reasoning in circles — ask first.
