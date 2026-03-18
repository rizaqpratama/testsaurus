# Testsaurus — Claude Code Guide

Web-based test case management tool. NestJS backend + Next.js frontend, SQLite database.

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
| Database | better-sqlite3 (SQLite) |
| Validation | class-validator + class-transformer |
| Config | @nestjs/config |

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
GET    /api/v1/test-cases                        # search across all
GET    /api/v1/projects/:projectId/test-cases    # list by project
GET    /api/v1/folders/:folderId/test-cases      # list by folder
POST   /api/v1/folders/:folderId/test-cases      # create (folder required)
GET    /api/v1/test-cases/:id
PATCH  /api/v1/test-cases/:id
DELETE /api/v1/test-cases/:id
GET    /api/v1/test-cases/:id/metadata
PUT    /api/v1/test-cases/:id/metadata           # upsert all metadata
DELETE /api/v1/test-cases/:id/metadata/:key
POST   /api/v1/test-cases/:testCaseId/tags/:tagId
DELETE /api/v1/test-cases/:testCaseId/tags/:tagId
```

**Tags** — `src/tags/`
```
GET    /api/v1/projects/:projectId/tags
POST   /api/v1/projects/:projectId/tags
DELETE /api/v1/tags/:id
```

**Test Runs** — `src/test-runs/`
```
GET    /api/v1/projects/:projectId/test-runs          list runs (newest first)
POST   /api/v1/projects/:projectId/test-runs          create run (body: name, description?, testCaseIds[])
GET    /api/v1/test-runs/:id                          get run with items + artifacts
PATCH  /api/v1/test-runs/:id                          update name/description/status
DELETE /api/v1/test-runs/:id                          delete run (cascade)
PATCH  /api/v1/test-run-items/:id                     update executionStatus/assignedTo/notes
POST   /api/v1/test-run-items/:id/artifacts           upload file (multipart, field: "file")
DELETE /api/v1/test-run-artifacts/:id                 delete artifact + file from disk
```

### Data Model

```
Project
  id, name, slug, description, color

Folder
  id, name, projectId, parentId (nullable), position
  → children: Folder[]        (self-referential tree)
  → testCases: TestCase[]

TestCase
  id, title, content (Gherkin text), folderId, projectId
  status: 'draft' | 'active' | 'deprecated'
  priority: 'low' | 'medium' | 'high' | 'critical'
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
  → artifacts: TestRunArtifact[]

TestRunArtifact
  id, testRunItemId, originalName, storedName, mimeType, size
  Files stored at backend/uploads/, served at GET /uploads/<storedName>
```

### Adding a new backend module
1. `nest g module <name>`, `nest g service <name>`, `nest g controller <name>`
2. Create entity in `src/<name>/<name>.entity.ts` — add to `DatabaseModule` entities array
3. Create DTOs in `src/<name>/dto/`
4. Import module in `app.module.ts`
5. TypeORM `synchronize: true` — schema updates automatically in dev

---

## Frontend Architecture

### Pages (`src/app/`)
```
/                                          → redirect or home
/projects/[projectId]/test-cases           → ProjectTree (hierarchical folder+TC view)
/projects/[projectId]/test-cases/new       → TestCaseForm (create)
/projects/[projectId]/test-cases/[id]      → TestCaseDetail (read)
/projects/[projectId]/test-cases/[id]/edit → TestCaseForm (edit)
```

### Key Components

| Component | Path | Purpose |
|---|---|---|
| `Sidebar` | `layout/Sidebar.tsx` | Project list + folder tree nav |
| `ProjectTree` | `test-cases/ProjectTree.tsx` | Main hierarchical folder+TC view |
| `TestCaseForm` | `test-cases/TestCaseForm.tsx` | Create/edit form with inline folder creation |
| `TestCaseDetail` | `test-cases/TestCaseDetail.tsx` | Read-only detail view |
| `GherkinEditor` | `editor/GherkinEditor.tsx` | CodeMirror 6, loaded dynamically (no SSR) |
| `MetadataEditor` | `test-cases/MetadataEditor.tsx` | Dynamic key-value pairs |
| `FolderForm` | `folders/FolderForm.tsx` | Create/edit folder |
| `GlobalModals` | `app/GlobalModals.tsx` | Modal orchestration via Zustand store |

### API Client (`src/lib/api/`)
Typed wrappers around fetch. All return typed responses.
- `projects.ts` — CRUD for projects
- `folders.ts` — CRUD + `getTree(projectId)` returning full nested tree
- `test-cases.ts` — CRUD, search, metadata, tags
- `tags.ts` — CRUD per project

### Global State (Zustand — `src/store/index.ts`)
```ts
activeProjectId: number | null
activeFolderId: number | null
sidebarCollapsed: boolean
activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'create-tag' | null
modalPayload: Record<string, any>
```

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
`POST /folders/:folderId/test-cases` — a folder must exist first. The `TestCaseForm` has inline folder creation for this case.

### native module rebuild after Node version change
If `better-sqlite3` fails with `NODE_MODULE_VERSION` mismatch:
```bash
npm rebuild better-sqlite3
```

### TypeORM synchronize
`synchronize: true` is enabled in dev — adding/changing entities auto-updates the SQLite schema. Do not use in production.

---

## Environment Variables

### Backend
| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | HTTP port |
| `FRONTEND_URL` | `http://localhost:3000` | CORS allowed origin |
| `DATABASE_PATH` | `./testsaurus.db` | SQLite file path |

### Frontend
| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | Backend base URL |
