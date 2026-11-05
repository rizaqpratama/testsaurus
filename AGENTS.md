# Testsaurus — Agent Guide

> **Canonical project guide for all AI agents.** Covers stack, commands, auth, design system, and architecture. For module-level backend detail, see `docs/backend/`.

Testsaurus is a workspace-based QA platform for Gherkin test case management, manual execution, AI-assisted generation, product knowledge retrieval, and project-scoped AI chat.

## Snapshot

- Backend: NestJS 11 + TypeORM + PostgreSQL + pgvector
- Frontend: Next.js 15 App Router + React 19 + Zustand + Tailwind CSS
- Runtime: Node.js 24+
- Monorepo: npm workspaces + Turbo
- Database: PostgreSQL + pgvector
- Shared package: `shared/` (domain types and API envelopes)
- Docs site: `fumadocs/` (Fumadocs on Next.js 16)
- MCP server: `mcp-server/` (published as `@testsaurus/mcp-server`)
- E2E harness: `e2e/` (Playwright + Testcontainers; not an npm workspace)

## Workspace Layout

```text
testsaurus/
├── backend/         NestJS API
├── frontend/        Next.js app
├── shared/          shared TypeScript types
├── fumadocs/        documentation site
├── mcp-server/      MCP tools for backend integration
├── e2e/             release-gate browser harness
├── docs/            markdown architecture and module docs
├── compose.e2e.yml  ephemeral full-stack stack for E2E
└── docker-compose.yml
```

## Commands

```bash
npm run dev              # all workspaces via Turbo
npm run build
npm run test
npm run typecheck        # backend, frontend, shared, mcp-server

npm run dev:backend
npm run dev:frontend
npm run dev:docs         # alias for fumadocs dev server (port 3006)

npm run build:backend
npm run build:frontend
npm run build:fumadocs
npm run build:mcp

npm run test:backend
npm run test:frontend

# E2E (from e2e/ — requires Docker)
cd e2e
npm install
npm run install:browsers
npm test                 # Playwright; starts compose.e2e.yml via Testcontainers
npm run test:ci          # forbid .only in CI
```

Default local URLs:

| Service | URL |
|---|---|
| Frontend | `http://localhost:3000` |
| Backend API | `http://localhost:3001/api/v1` |
| Swagger | `http://localhost:3001/api/docs` |
| OpenAPI YAML | `http://localhost:3001/api/yaml` |
| Fumadocs | `http://localhost:3006/docs` |
| Docs via frontend rewrite | `http://localhost:3000/docs` |

## Current Repo State

- Root scripts are Turbo-based.
- Frontend auth uses Auth0 sessions; backend auth validates Auth0 bearer JWTs.
- API keys (`X-API-Key`) are supported for automation and integrations.
- `shared/` is the canonical home for cross-workspace domain types; `backend/src/identity/public/scopes.ts` and `frontend/src/lib/scopes.ts` mirror project-scope enums (keep them in sync).
- E2E harness scaffolding exists under `e2e/` with `compose.e2e.yml`; browser flows are still being added (smoke spec is currently skipped).
- Known gaps: frontend type-export/build issues, incomplete frontend test/lint coverage, and occasional shared-package resolution friction during builds.

## Backend

### Architecture migration

The [approved backend architecture standard](docs/architecture/testsaurus-backend-architecture-standard.md)
is authoritative despite its current status field. Follow the
[backend architecture conventions](docs/architecture/backend-architecture-conventions.md)
for the five context skeletons, vertical slices, ownership map, public contracts,
transaction preservation, and cross-cutting decision gates. ARCH-01 adds the
foundation; existing flat modules remain active until their owning migration.
Do not treat the skeleton as permission to migrate unrelated operations or bypass
another context's public contracts.

### Global behavior

- API prefix: `/api/v1`
- Swagger: `/api/docs`
- OpenAPI YAML: `/api/yaml`
- Response envelope: `{ data, meta }`
- Global `ValidationPipe`
- Global `TransformInterceptor`
- Global `HttpExceptionFilter`
- CORS origin from `FRONTEND_URL`

### Authentication

Current implementation:

- Frontend authenticates the browser with Auth0
- Frontend obtains an Auth0 access token in `frontend/src/app/layout.tsx`
- `UserProvider` stores the bearer token for frontend API requests and syncs user data through `POST /users/sync`
- Frontend API calls send `Authorization: Bearer <token>`
- Backend `AuthGuard` validates the JWT using Auth0 JWKS, stores the JWT payload on the request, and loads the local user via `IdentityFacade.findByAuth0Sub(payload.sub)`
- `@AllowNewUser()` is used for first-time sync so a user can be created before normal guarded access
- `ApiKeyGuard` runs before `AuthGuard`; a valid `X-API-Key` header sets `req.apiKeyAuth` and skips JWT validation
- User API keys are created in settings (`/settings/api-keys`) with selected project scopes

### Authorization

- Project permissions use the `Scope` enum in `backend/src/identity/public/scopes.ts`
- `@RequireScope()` on controllers is enforced by `ProjectScopeGuard`
- Super-admin routes use `SuperAdminGuard`
- AI chat endpoints additionally require `AI_CHAT` (OAuth scope for external clients; not yet exposed in the frontend scope picker)

### Major backend modules

- `projects`
- `test-suites` (GitHub workflows)
- `folders`
- `test-cases`
- `test-runs` (manual execution, GitHub ingest)
- `users` (incl. API keys and integration settings)
- `roles`
- `tags`
- `generation-profiles`
- `product-knowledge`
- `embedding`
- `ai-generation` (LangGraph workflows)
- `ai-chat` (LangGraph chat)
- `prompt-templates`
- `llm-model-cards` (system + personal BYOK)
- `cucumber-import`
- `jira`
- `audit-log`
- `project-backups`
- `scheduler`
- `storage` (S3/MinIO; imported by other modules, not a top-level HTTP module)

## Frontend

### Major app areas

- `/projects`
- `/projects/[projectId]`
- `/projects/[projectId]/test-cases`
- `/projects/[projectId]/folders/[folderId]`
- `/projects/[projectId]/test-runs`
- `/projects/[projectId]/embedded-scenarios`
- `/projects/[projectId]/generation-profiles`
- `/projects/[projectId]/knowledge`
- `/projects/[projectId]/cucumber-import`
- `/projects/[projectId]/settings/*` (general, members, backup, plans-workflows)
- `/projects/[projectId]/members`
- `/settings` (profile, appearance, api-keys, integrations, llm-models)
- `/admin/users`
- `/admin/roles`
- `/admin/prompts`
- `/admin/schedules`
- `/admin/llm-models`
- `/github/callback`

### Design System Reference

**All UI work MUST reference `DESIGN.md` at repo root.** This file defines the canonical color tokens, typography scale, spacing system, radius scale, and component specs. Before implementing any frontend feature, read `DESIGN.md` and use the project's CSS custom properties (defined in `frontend/src/app/globals.css`).

Key guidelines:
- **No raw Tailwind colors** (`gray-*`, `red-*`, `indigo-*`, `purple-*`, `orange-*`, `brand-*`). Use `var(--*)` tokens.
- **No `font-bold`** (700). Maximum weight is `font-semibold` (600).
- **No `dark:` prefixes**. CSS variables auto-invert in dark mode.
- **Page width**: `max-w-6xl` for all pages.
- **Error states**: `bg-[var(--destructive)]/10 text-[var(--destructive)]`.

### Frontend architecture notes

- App shell is built in `frontend/src/app/layout.tsx`
- `UserProvider` performs backend user sync
- `UserGate` waits for `userReady`
- Zustand store includes tabs and split-view state in addition to project/modal state
- `GherkinEditor` is client-only
- `useSearchParams` consumers still need `Suspense`
- `/docs` is rewritten through the frontend to the Fumadocs server (`DOCS_URL`, default `http://localhost:3006`)

## Infrastructure

Current `docker-compose.yml` includes:

- `postgres`
- `backend`
- `frontend`
- `fumadocs`

Current compose-specific facts:

- PostgreSQL host port is `5433`
- PostgreSQL image is `pgvector/pgvector:0.8.2-pg18-trixie`
- compose expects external network `minio_minionetwork` (object storage is external to compose)
- frontend image build bakes `NEXT_PUBLIC_API_URL`

### E2E stack (`compose.e2e.yml`)

Used by `e2e/` via Testcontainers `DockerComposeEnvironment`. Each run builds and starts an isolated stack:

- `postgres` (port `35432` on host when mapped)
- `minio` (S3 fake)
- `fake-auth` (minimal OIDC/JWKS stub)
- `fake-jira` (Jira/Confluence stub)
- `backend` (port `3301`)
- `frontend` (port `3300`)

Playwright `globalSetup` waits for backend and frontend health checks, writes runtime URLs to `e2e/.runtime-state.json`, and `globalTeardown` tears the stack down.

Design reference: `docs/superpowers/specs/2026-06-03-e2e-testcontainers-release-gate-design.md`

### LLM model cards (system + BYOK)

- **System models**: API keys live in server environment variables, not in the database. Each system `LlmModelCard` row selects provider + model id; the backend maps provider to the matching env keys.
- **Personal BYOK**: user-supplied keys are stored encrypted (AES-256-GCM). Set `LLM_CREDENTIALS_ENCRYPTION_KEY` (32-byte value; base64 or 64-char hex) before creating personal cards.
- **Providers are `openai | gemini | anthropic`**, each pinned to its official endpoint. There is deliberately no per-card base URL: a caller-supplied endpoint plus a decrypted API key is a credential-exfiltration primitive. `glm` and `ollama` existed only to use that field and were retired with it.
- **Model ids are not free text.** `POST /ai/llm-model-cards/available-models` lists the models the provider itself reports (using the typed key, the card's stored key, or the server env key, in that order), and card writes reject an id that list doesn't contain.

Typical environment variables:

- `GOOGLE_API_KEY` — Gemini (`provider: gemini`) and bootstrap fallback when no platform default card is set
- `OPENAI_API_KEY` — OpenAI (`openai`)
- `ANTHROPIC_API_KEY` — Anthropic (`anthropic`)

Each also backs the model-list lookup for its provider when a card has no stored key.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
