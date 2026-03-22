# Testsaurus — Antigravity Project Rules

Web-based test case management (Gherkin/BDD). NestJS 10 backend + Next.js 15 frontend, PostgreSQL.

---

## Quick Reference

| Service   | URL                          | Start command       |
|-----------|------------------------------|---------------------|
| Frontend  | http://localhost:3000        | `npm run dev`       |
| Backend   | http://localhost:3001/api/v1 | `npm run dev`       |

```bash
npm run dev           # both services via concurrently
npm run dev:backend   # NestJS only
npm run dev:frontend  # Next.js only
```

---

## Tech Stack

### Backend (`backend/`)
- **NestJS 10** + **TypeORM 0.3** + **PostgreSQL**
- Validation: `class-validator` + `class-transformer`
- Config: `@nestjs/config`

### Frontend (`frontend/`)
- **Next.js 15** App Router + **Tailwind CSS**
- State: **Zustand** (`src/store/index.ts`)
- Editor: **CodeMirror 6** (Gherkin syntax)
- HTTP: custom fetch wrapper (`src/lib/api/client.ts`)

---

## Backend

### Global setup (`main.ts`)
- `ValidationPipe` — whitelist + transform
- `TransformInterceptor` — wraps ALL responses in `{ data, meta: { timestamp } }`
- `HttpExceptionFilter` — standardized error JSON
- CORS — `http://localhost:3000` (override via `FRONTEND_URL`)

### API Response shape
```ts
// Single item
{ data: T, meta: { timestamp: string } }

// List / paginated
{ data: T[], meta: { page, limit, total, pages, timestamp } }
```
Always access payload via `r.data`.

### Endpoints summary
```
Projects:   GET|POST /api/v1/projects
            GET|PATCH|DELETE /api/v1/projects/:id
            GET /api/v1/projects/:id/stats

Folders:    GET|POST /api/v1/projects/:projectId/folders
            PATCH|DELETE /api/v1/projects/:projectId/folders/:id

Test Cases: GET /api/v1/test-cases  (search: q, projectId, folderId, status, priority, tags)
            GET /api/v1/projects/:projectId/test-cases
            GET|POST /api/v1/folders/:folderId/test-cases
            GET|PATCH|DELETE /api/v1/test-cases/:id
            GET|PUT /api/v1/test-cases/:id/metadata
            DELETE /api/v1/test-cases/:id/metadata/:key
            POST|DELETE /api/v1/test-cases/:testCaseId/tags/:tagId

Tags:       GET|POST /api/v1/projects/:projectId/tags
            DELETE /api/v1/tags/:id

Test Runs:  GET|POST /api/v1/projects/:projectId/test-runs
            GET|PATCH|DELETE /api/v1/test-runs/:id
            PATCH /api/v1/test-run-items/:id
            POST /api/v1/test-run-items/:id/artifacts  (multipart, field: "file", optional: stepIndex)
            DELETE /api/v1/test-run-artifacts/:id
```

### Data model
```
Project       id, name, slug, description, color

Folder        id, name, description (markdown), background (Gherkin), projectId, parentId, position
              → children: Folder[]  (self-referential tree)

TestCase      id, refId (TC-N), title, content (Gherkin), folderId, projectId
              status: draft | active | deprecated
              priority: low | medium | high | critical
              → metadata: TestCaseMetadata[]  (key-value)
              → tags: Tag[]  (many-to-many)

Tag           id, name, projectId, color

TestRun       id, name, description, projectId
              status: not_started | in_progress | completed
              → items: TestRunItem[]

TestRunItem   id, testRunId, testCaseId
              executionStatus: not_executed | passed | failed | skipped | error | other
              assignedTo (nullable), notes (nullable)
              stepStatuses (nullable JSON): [{ index, status, outlineRow? }]
              → artifacts: TestRunArtifact[]

TestRunArtifact  id, testRunItemId, originalName, storedName, mimeType, size
                 stepIndex: null = run-level attachment, N = attached to step N
                 Files: backend/uploads/, served at GET /uploads/<storedName>
```

### Adding a new module
1. `nest g module <name>` + `nest g service <name>` + `nest g controller <name>`
2. Entity in `src/<name>/<name>.entity.ts` — add to `DatabaseModule` entities array
3. DTOs in `src/<name>/dto/`
4. Import in `app.module.ts`
5. `synchronize: true` auto-migrates schema in dev

---

## Frontend

### File naming
- **PascalCase** for all components: `Button.tsx`, `EmptyState.tsx`
- **kebab-case** for non-component utilities: `gherkin-lang.ts`
- Next.js route files (`page.tsx`, `layout.tsx`, `globals.css`) stay lowercase

### Pages
```
/                                                   → redirect / home
/projects/[projectId]                               → ProjectDashboard
/projects/[projectId]/test-cases                    → ProjectTree
/projects/[projectId]/test-cases/new                → TestCaseForm (supports ?folderId=)
/projects/[projectId]/test-cases/[id]               → TestCaseDetail
/projects/[projectId]/test-cases/[id]/edit          → TestCaseForm
/projects/[projectId]/folders/[folderId]            → FolderDetail
/projects/[projectId]/test-runs                     → test run list
/projects/[projectId]/test-runs/new                 → TestRunForm
/projects/[projectId]/test-runs/[runId]             → TestRunDetail
```

### Key components
| Component         | Path                              | Purpose                                      |
|-------------------|-----------------------------------|----------------------------------------------|
| `Sidebar`         | `layout/Sidebar.tsx`              | Project picker + folder tree nav             |
| `TopBar`          | `layout/TopBar.tsx`               | Search trigger (Cmd+K) + user menu           |
| `SearchDialog`    | `search/SearchDialog.tsx`         | Command-palette search                       |
| `ProjectDashboard`| `projects/ProjectDashboard.tsx`   | Stats, pass-rate trend, charts               |
| `ProjectTree`     | `test-cases/ProjectTree.tsx`      | Hierarchical folder + TC view                |
| `TestCaseForm`    | `test-cases/TestCaseForm.tsx`     | Create/edit with inline folder creation      |
| `TestCaseDetail`  | `test-cases/TestCaseDetail.tsx`   | Read-only; shows inherited Background        |
| `FolderDetail`    | `folders/FolderDetail.tsx`        | Folder page + import .feature button         |
| `GherkinEditor`   | `editor/GherkinEditor.tsx`        | CodeMirror 6, SSR-disabled                   |
| `MetadataEditor`  | `test-cases/MetadataEditor.tsx`   | Dynamic key-value pairs                      |
| `TestRunDetail`   | `test-runs/TestRunDetail.tsx`     | Step-by-step execution + drag-drop uploads   |
| `GlobalModals`    | `app/GlobalModals.tsx`            | Modal orchestration via Zustand              |

### Gherkin utilities (`src/lib/gherkin.ts`)
| Function | Purpose |
|---|---|
| `parseSteps(content)` | Extract step lines (Given/When/Then/And/But) |
| `colorizeStep(step)` | Return `{ keyword, colorClass, rest, indent }` |
| `compileScenarioOutline(content)` | Expand Outline × Examples → `CompiledScenario[]` |
| `injectTagsIntoContent(content, tags)` | Insert `@tag` line before Scenario |
| `parseFeatureFile(text)` | Parse `.feature` → `{ featureTitle, background, scenarios[] }` |

### API client (`src/lib/api/`)
- `projects.ts` — CRUD + `getStats(projectId)`
- `folders.ts` — CRUD + `getTree(projectId)` (full nested tree, no manual tree-build needed)
- `test-cases.ts` — CRUD, search, metadata, tags
- `tags.ts` — CRUD per project
- `test-runs.ts` — CRUD, `updateItem`, `uploadArtifact(itemId, file, stepIndex?)`, `deleteArtifact`

### Zustand store (`src/store/index.ts`)
```ts
activeProjectId: number | null
activeFolderId: number | null
sidebarCollapsed: boolean
activeModal: 'create-project' | 'edit-project' | 'create-folder' | 'edit-folder' | 'create-tag' | 'search' | null
modalPayload: unknown
projectsVersion: number   // increment to trigger project list refresh
```

---

## Rules & Gotchas

1. **`useSearchParams` needs Suspense** — wrap the consuming component in `<Suspense>`, or the page hangs in App Router.
   ```tsx
   // CORRECT
   function Content() { const sp = useSearchParams(); ... }
   export default function Page() {
     return <Suspense fallback={<Spinner />}><Content /></Suspense>;
   }
   ```

2. **GherkinEditor is client-only** — always import with `dynamic(..., { ssr: false })`.

3. **Test case requires a folderId** — `POST /folders/:folderId/test-cases`. `TestCaseForm` has inline folder creation; new TC page accepts `?folderId=`.

4. **Folder Background** — Gherkin text shared across all TCs in a folder (Cucumber Background concept). Displayed in `TestCaseDetail` (walks ancestor chain) and `TestRunDetail` (above scenario steps). Auto-populated on `.feature` import.

5. **stepStatuses JSON** — `[{ index, status, outlineRow? }]`. `index` = merged step index (background first, then scenario). `outlineRow` = set for Scenario Outline rows. `executionStatus` is auto-derived when any step updates.

6. **TypeORM `synchronize: true`** — dev only; auto-migrates schema. Never in production.

7. **Folder tree** — `foldersApi.getTree(projectId)` returns the full nested tree; no need to build it client-side.

8. **Search** (`Cmd+K`) — `SearchDialog` matches `title`, `content`, `refId`, `folder.name`. Scoped to active project by default with an all-projects toggle.

---

## Environment Variables

### Backend (`backend/.env`)
| Variable       | Default                  |
|----------------|--------------------------|
| `PORT`         | `3001`                   |
| `FRONTEND_URL` | `http://localhost:3000`  |
| `DB_HOST`      | `localhost`              |
| `DB_PORT`      | `5432`                   |
| `DB_USERNAME`  | `testsaurus_dev`         |
| `DB_PASSWORD`  | `testsaurus_dev`         |
| `DB_NAME`      | `testsaurus`             |

### Frontend (`frontend/.env.local`)
| Variable               | Default                          |
|------------------------|----------------------------------|
| `NEXT_PUBLIC_API_URL`  | `http://localhost:3001/api/v1`   |
