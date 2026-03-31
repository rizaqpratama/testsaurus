# Testsaurus — Antigravity Project Rules

Web-based test case management (Gherkin/BDD) with AI-assisted generation. NestJS 10 backend + Next.js 15 frontend, PostgreSQL + pgvector.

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
| Concern | Library |
|---|---|
| Framework | NestJS 10 |
| ORM | TypeORM 0.3 |
| Database | PostgreSQL + pgvector extension |
| Validation | `class-validator` + `class-transformer` |
| Config | `@nestjs/config` |
| AI | `@google/genai` (Gemini embedding + generation) |
| File storage | S3-compatible (MinIO in dev) via custom `StorageService` |
| PDF parsing | `pdf-parse` |

### Frontend (`frontend/`)
| Concern | Library |
|---|---|
| Framework | Next.js 15 (App Router) |
| Styling | Tailwind CSS + **shadcn/ui** (`components.json` present) |
| State | Zustand (`src/store/index.ts`) |
| Editor | CodeMirror 6 (Gherkin syntax) |
| HTTP | Custom fetch wrapper (`src/lib/api/client.ts`) |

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

Folders:    GET|POST /api/v1/projects/:projectId/folders     # GET returns full nested tree
            PATCH|DELETE /api/v1/projects/:projectId/folders/:id

Test Cases: GET /api/v1/test-cases  (search: q, projectId, folderId, status, priority, tags)
            GET /api/v1/projects/:projectId/test-cases
            GET|POST /api/v1/folders/:folderId/test-cases
            GET|PATCH|DELETE /api/v1/test-cases/:id
            GET|PUT /api/v1/test-cases/:id/metadata
            DELETE /api/v1/test-cases/:id/metadata/:key
            POST|DELETE /api/v1/test-cases/:testCaseId/tags/:tagId
            GET /api/v1/test-cases/:id/similar               # semantic similarity search
            POST /api/v1/projects/:projectId/test-cases/search-semantic
            POST /api/v1/projects/:projectId/test-cases/reembed  # SuperAdmin only
            GET /api/v1/projects/:projectId/steps            # unique steps for autocomplete

Embedded Scenarios:
            GET|POST /api/v1/projects/:projectId/embedded-scenarios
            (TestCase rows with isEmbedded=true; excluded from similarity checks)

Tags:       GET|POST /api/v1/projects/:projectId/tags
            DELETE /api/v1/tags/:id

Test Runs:  GET|POST /api/v1/projects/:projectId/test-runs
            GET|PATCH|DELETE /api/v1/test-runs/:id
            PATCH /api/v1/test-run-items/:id
            POST /api/v1/test-run-items/:id/artifacts  (multipart, field: "file", optional: stepIndex)
            DELETE /api/v1/test-run-artifacts/:id

Users & Members:
            POST /api/v1/users/sync                          # upsert user from auth token (call on login)
            GET /api/v1/users                                # SuperAdmin only
            PATCH /api/v1/users/:id/super-admin              # SuperAdmin only
            GET /api/v1/projects/:projectId/members/me       # my roles in this project
            GET|POST /api/v1/projects/:projectId/members     # SuperAdmin only
            PATCH|DELETE /api/v1/projects/:projectId/members/:userId  # SuperAdmin only

Roles:      GET|POST /api/v1/roles
            GET|PATCH|DELETE /api/v1/roles/:id

Generation Profiles:
            GET|POST /api/v1/projects/:projectId/generation-profiles
            GET|PATCH|DELETE /api/v1/generation-profiles/:id

AI Generation:
            GET /api/v1/projects/:projectId/jira/tickets/:ticketId
            POST /api/v1/projects/:projectId/ai/generate            # from AC text
            POST /api/v1/projects/:projectId/ai/generate-from-jira  # from Jira ticket

Product Knowledge:
            GET|POST /api/v1/projects/:projectId/knowledge
            POST /api/v1/projects/:projectId/knowledge/upload        # multipart
            POST /api/v1/projects/:projectId/knowledge/confluence
            GET|PATCH|DELETE /api/v1/knowledge/:id
            POST /api/v1/knowledge/:id/reindex
```

### Data model
```
Project       id, name, slug, description, color

Folder        id, name, description (markdown), background (Gherkin), projectId, parentId, position
              → children: Folder[]  (self-referential tree)
              background: shared Gherkin preconditions for all TCs in the folder

TestCase      id, refId (TC-N), title, content (Gherkin), folderId, projectId
              status: draft | active | deprecated
              priority: low | medium | high | critical
              isEmbedded: boolean  — true = Embedded Scenario (excluded from similarity)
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
                 Files stored in S3 (local uploads/ in dev), served at GET /uploads/<storedName>

User          id, email, name, isSuperAdmin
              → projectMemberships: ProjectMember[]

ProjectMember id, projectId, userId
              → roles: Role[]

Role          id, name, scopes: Scope[]  (see src/common/scopes.ts)

GenerationProfile  id, projectId, name, description, content (plain-text guidelines for AI)

KnowledgeDocument  id, projectId, name, description
                   sourceType: manual | file | confluence
                   sourceUrl (nullable), storedFileKey (nullable, S3 key)
                   contentLength, chunkCount, indexedAt
```

**pgvector tables** (raw SQL, not TypeORM entities):
- `test_case_embeddings(test_case_id PK, embedding vector(768), embedded_at)` — HNSW index
- `knowledge_chunks(id, document_id FK, chunk_index, content, embedding vector(768))` — HNSW index

### Authorization
- **SuperAdmin** (`User.isSuperAdmin = true`): bypasses all scope checks
- **ProjectScopeGuard**: resolves `projectId` from route params, checks `ProjectMember.roles[].scopes`
- **`@RequireScope(scope, entityType?)`**: applied per endpoint; `entityType` needed when param is `:id` of a non-project entity (e.g. `'TestCase'`, `'KnowledgeDocument'`)

### Adding a new module
1. `nest g module <name>` + `nest g service <name>` + `nest g controller <name>`
2. Entity in `src/<name>/<name>.entity.ts` — add to `DatabaseModule` entities array
3. DTOs in `src/<name>/dto/`
4. Import in `app.module.ts`
5. `synchronize: true` auto-migrates schema in dev
6. If entity needs scope-guarded routes by `/:id`, add it to `EntityType` union in `src/common/decorators/require-scope.decorator.ts` and add a `case` to `ProjectScopeGuard.resolveByEntityType()`

---

## Frontend

### File naming
- **PascalCase** for all components: `Button.tsx`, `EmptyState.tsx`
- **kebab-case** for non-component utilities: `gherkin-lang.ts`
- Next.js route files (`page.tsx`, `layout.tsx`, `globals.css`) stay lowercase

### Pages
```
/                                                           → redirect / home
/projects/[projectId]                                       → ProjectDashboard
/projects/[projectId]/test-cases                            → ProjectTree
/projects/[projectId]/test-cases/new                        → TestCaseForm (supports ?folderId=)
/projects/[projectId]/test-cases/[testCaseId]               → TestCaseDetail
/projects/[projectId]/test-cases/[testCaseId]/edit          → TestCaseForm
/projects/[projectId]/folders/[folderId]                    → FolderDetail
/projects/[projectId]/test-runs                             → test run list
/projects/[projectId]/test-runs/new                         → TestRunForm
/projects/[projectId]/test-runs/[runId]                     → TestRunDetail
/projects/[projectId]/embedded-scenarios                    → embedded scenario list
/projects/[projectId]/embedded-scenarios/new                → create embedded scenario
/projects/[projectId]/embedded-scenarios/[id]               → embedded scenario detail
/projects/[projectId]/embedded-scenarios/[id]/edit          → edit embedded scenario
/projects/[projectId]/generation-profiles                   → AI generation profiles
/projects/[projectId]/knowledge                             → product knowledge documents
/projects/[projectId]/members                               → project members (SuperAdmin)
```

### Key components
| Component | Path | Purpose |
|---|---|---|
| `Sidebar` | `layout/Sidebar.tsx` | Project picker + folder tree nav + all project nav items |
| `TopBar` | `layout/TopBar.tsx` | Search trigger (Cmd+K) + user menu |
| `SearchDialog` | `search/SearchDialog.tsx` | Command-palette search (title, content, refId, folder name) |
| `ProjectDashboard` | `projects/ProjectDashboard.tsx` | Stats, TC breakdown, pass-rate trend, tag/folder/team charts |
| `ProjectTree` | `test-cases/ProjectTree.tsx` | Hierarchical folder + TC view |
| `TestCaseForm` | `test-cases/TestCaseForm.tsx` | Create/edit with inline folder creation |
| `TestCaseDetail` | `test-cases/TestCaseDetail.tsx` | Read-only; shows inherited Background from ancestors |
| `FolderDetail` | `folders/FolderDetail.tsx` | Folder page + import .feature button |
| `FolderForm` | `folders/FolderForm.tsx` | Create/edit folder modal |
| `GherkinEditor` | `editor/GherkinEditor.tsx` | CodeMirror 6, SSR-disabled |
| `MetadataEditor` | `test-cases/MetadataEditor.tsx` | Dynamic key-value pairs |
| `TestRunDetail` | `test-runs/TestRunDetail.tsx` | Step-by-step execution + drag-drop uploads |
| `GenerateFromJiraModal` | `ai/GenerateFromJiraModal.tsx` | AI TC generation from Jira or raw AC text; profile selector |
| `GlobalModals` | `app/GlobalModals.tsx` | Modal orchestration via Zustand |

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
- `folders.ts` — CRUD + `getTree(projectId)` (full nested tree)
- `test-cases.ts` — CRUD, search, metadata, tags
- `tags.ts` — CRUD per project
- `test-runs.ts` — CRUD, `updateItem`, `uploadArtifact(itemId, file, stepIndex?)`, `deleteArtifact`
- `users.ts` — sync, list, members, `getMyProjectRoles(projectId)`
- `roles.ts` — CRUD
- `ai-generation.ts` — `fetchJiraTicket`, `generateFromAC`, `generateFromJira`
- `generation-profiles.ts` — CRUD per project
- `product-knowledge.ts` — `list`, `get`, `createText`, `createConfluence`, `uploadFile`, `update`, `delete`, `reindex`

### Zustand store (`src/store/index.ts`)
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
`useHasScope(scope)` from `src/lib/useProjectScope.ts` — returns `true` if the current user has the given scope in the active project, or is a SuperAdmin. Use to conditionally render UI elements.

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

4. **Folder Background** — Gherkin text shared across all TCs in a folder. Displayed in `TestCaseDetail` (walks ancestor chain) and `TestRunDetail` (above scenario steps). Auto-populated on `.feature` import.

5. **stepStatuses JSON** — `[{ index, status, outlineRow? }]`. `index` = merged step index (background first, then scenario). `outlineRow` = set for Scenario Outline rows. `executionStatus` is auto-derived when any step updates.

6. **TypeORM `synchronize: true`** — dev only; auto-migrates schema. Never in production.

7. **Folder tree** — `foldersApi.getTree(projectId)` returns the full nested tree; no need to build it client-side.

8. **Search** (`Cmd+K`) — `SearchDialog` matches `title`, `content`, `refId`, `folder.name`. Scoped to active project by default with an all-projects toggle.

9. **Embedded Scenarios** — `TestCase` rows with `isEmbedded = true`. Excluded from semantic similarity/duplicate checks. Listed and managed under `/embedded-scenarios`.

10. **AI generation flow** — User opens `GenerateFromJiraModal` → enters Jira ticket ID or raw AC text → backend fetches generation profile + RAG chunks (product knowledge) + existing TC context → Gemini prompt → JSON response → frontend shows proposals for import.

11. **Scope-guarded routes by `:id`** — When adding a route where `:id` refers to a non-project entity, always pass `entityType` to `@RequireScope`. Guards resolve project ownership via DB lookup.

12. **PostgreSQL permissions** — If a new DB user gets `permission denied for schema public`:
    ```sql
    GRANT ALL ON SCHEMA public TO <username>;
    ALTER DATABASE <dbname> OWNER TO <username>;
    ```

---

## Environment Variables

### Backend (`backend/.env`)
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
| `GOOGLE_API_KEY` | — | Enables embeddings (`gemini-embedding-001`) and AI generation. Leave empty to disable. |
| `JIRA_BASE_URL` | — | Jira instance base URL |
| `JIRA_USER_EMAIL` | — | Atlassian account email |
| `JIRA_API_TOKEN` | — | Atlassian API token |
| `CONFLUENCE_BASE_URL` | _(falls back to `JIRA_BASE_URL`)_ | Confluence base URL if different |

### Frontend (`frontend/.env.local`)
| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001/api/v1` | Backend base URL |
