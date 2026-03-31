# Backend Overview

**Framework**: NestJS 10  
**Runtime**: Node.js 20+  
**Entry point**: `backend/src/main.ts`  
**Base URL**: `http://localhost:3001/api/v1`

---

## Bootstrap (`main.ts`)

The application is bootstrapped via `NestFactory.create(AppModule)` with the following global configuration:

| Feature | Detail |
|---|---|
| Global prefix | `/api/v1` (excludes `GET /uploads/:key`) |
| CORS | Origin: `FRONTEND_URL` env var (default `http://localhost:3000`) |
| ValidationPipe | `whitelist: true`, `transform: true` — strips unknown fields and coerces types |
| TransformInterceptor | Wraps **all** responses in `{ data, meta: { timestamp } }` |
| HttpExceptionFilter | Converts HTTP exceptions into `{ statusCode, error, message }` JSON |

### Response Envelope

Every endpoint returns data inside a standardized wrapper:

```json
// Single item
{ "data": { … }, "meta": { "timestamp": "2025-01-01T00:00:00.000Z" } }

// Paginated list
{ "data": [ … ], "meta": { "page": 1, "limit": 20, "total": 100, "pages": 5, "timestamp": "…" } }
```

Always access the payload via `response.data`.

---

## Module Registry (`app.module.ts`)

Modules are registered in dependency order:

```
ConfigModule (global)
CacheModule (global, in-memory TTL cache)
DatabaseModule
GuardsModule
AuditLogModule
RolesModule
EmbeddingModule
JiraModule
GenerationProfilesModule
ProductKnowledgeModule
AiGenerationModule
AiChatModule
UsersModule
ProjectsModule
FoldersModule
TestCasesModule
TagsModule
TestRunsModule
```

---

## Database

- **ORM**: TypeORM 0.3 with `synchronize: true` in development (auto-migrates schema on startup)
- **Database**: PostgreSQL 15+ with the `pgvector` extension enabled
- Config loaded from `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` environment variables

### TypeORM Entity List

| Entity | Table | Module |
|---|---|---|
| `Project` | `projects` | projects |
| `Folder` | `folders` | folders |
| `TestCase` | `test_cases` | test-cases |
| `TestCaseMetadata` | `test_case_metadata` | test-cases |
| `Tag` | `tags` | tags |
| `TestRun` | `test_runs` | test-runs |
| `TestRunItem` | `test_run_items` | test-runs |
| `TestRunArtifact` | `test_run_artifacts` | test-runs |
| `User` | `users` | users |
| `ProjectMember` | `project_members` | users |
| `Role` | `roles` | roles |
| `GenerationProfile` | `generation_profiles` | generation-profiles |
| `KnowledgeDocument` | `knowledge_documents` | product-knowledge |
| `AuditLog` | `audit_logs` | audit-log |

### pgvector Raw Tables (managed by EmbeddingService)

| Table | Purpose |
|---|---|
| `test_case_embeddings` | 768-dim HNSW vector index per test case |
| `knowledge_chunks` | 768-dim HNSW vector index per knowledge chunk |

---

## Caching

`@nestjs/cache-manager` (in-memory) is registered globally. Services use it for:

| Cache Key Pattern | TTL | Purpose |
|---|---|---|
| `projects:user:{id}:v{gen}` | 5 min | Project list per user |
| `projects:gen` | 1 hr | Generation key to bust project cache |
| `tc:list:{projectId}:v{gen}:…` | 5 min | Test case paginated list |
| `tc:gen:{projectId}` | 1 hr | Generation key to bust TC cache |
| `tree:{projectId}` | 10 min | Folder tree |
| `steps:{projectId}` | 15 min | Unique Gherkin steps for autocomplete |
| `stats:{projectId}` | 5 min | Dashboard stats |
| `user:sub:{auth0Sub}` | 5 min | User by Auth0 sub |
| `user:roles:{userId}:{projectId}` | 10 min | User roles per project |
| `audit:actors:{type}:{id}` | 5 min | Create/update actor info |
| `similar:{testCaseId}` | cleared on embed | Similar TC cache |

---

## Authentication Flow

1. Frontend sends a request with a JWT Bearer token in the `Authorization` header.
2. `AuthGuard` (applied globally) decodes the JWT and loads the user from the database by `auth0Sub`.
3. The resolved `User` object is set at `req.user`.
4. `ProjectScopeGuard` (applied per endpoint via `@RequireScope`) checks if the user has the required scope within the resolved project.
5. `SuperAdminGuard` is applied to write/delete operations on top-level resources (projects, roles, members).

See [Common: Guards & Scopes](./common-guards.md) for full details.
