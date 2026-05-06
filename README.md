# Testsaurus

Testsaurus is a web-based QA platform built around Gherkin/BDD workflows. It combines project and folder-based test organization, manual test run execution, AI-assisted generation, product knowledge retrieval, and a project-scoped AI assistant.

## Current Stack

| Layer | Current state |
|---|---|
| Monorepo | npm workspaces + Turbo |
| Runtime | Node.js 24+ |
| Backend | NestJS 11 + TypeORM 0.3 + PostgreSQL + pgvector |
| Frontend | Next.js 15 App Router + React 19 + Zustand + Tailwind CSS |
| Shared types | `shared/` workspace package |
| Docs site | Docusaurus in `docs-site/` |
| Auth | Auth0 sessions on the frontend, Auth0 bearer JWT validation on the backend |
| AI | Google Gemini + LangGraph (chat + generation pipelines) |

## Workspace Layout

```text
testsaurus/
|-- backend/      NestJS API
|-- frontend/     Next.js app
|-- shared/       shared TypeScript types
|-- docs/         markdown documentation
|-- docs-site/    Docusaurus site for docs/
|-- conf/         nginx configs
`-- docker-compose.yml
```

## Scripts

Root scripts are Turbo-powered:

```bash
npm run dev            # turbo dev
npm run build          # turbo build
npm run test           # turbo test

npm run dev:backend
npm run dev:frontend
npm run dev:docs

npm run build:backend
npm run build:frontend
npm run test:backend
npm run test:frontend
```

Default local URLs:

| Service | URL |
|---|---|
| Frontend | `http://localhost:3000` |
| Backend API | `http://localhost:3001/api/v1` |
| Swagger | `http://localhost:3001/api/docs` |
| Docs site | `http://localhost:3005/docs/` |

## Current Workspace Status

The repository is active but not fully green at the moment:

- `backend` build currently fails in this workspace due to unresolved LangChain package/module resolution (`@langchain/*`) after the LangGraph integration.
- `frontend` still has a type-export issue around `@/types` during production build.
- `frontend` test coverage is still a placeholder.
- `frontend` linting is not fully configured yet and `next lint` prompts interactively.

These are current repository facts, not intended production-state guarantees.

## Recent Changes

- Merged `origin/feature/langgraph` into `dev`.
- AI chat and AI generation were migrated to LangGraph-based orchestration.
- Added backend architecture documentation for the AI graph stack at `docs/backend/modules/ai-graph.md`.

## Core Features

- Projects and nested folders for organizing Gherkin test cases
- Folder-level `Background` support inherited by descendant test cases
- Test case metadata, tags, status, and priority
- Embedded scenarios (`isEmbedded`) for reusable Gherkin snippets
- Manual test runs with per-step execution state and attachments
- Jira comment posting from test run items
- Product knowledge ingestion from text, files, and Confluence
- AI generation from raw acceptance criteria or Jira tickets
- Project-scoped AI chat with session history, references, and proposal payloads
- Semantic similarity search and re-embedding support
- Roles, scopes, project membership, and super-admin behavior
- Audit log for key entity changes

## Authentication And Authorization

Current auth is split across frontend and backend:

- The frontend uses Auth0 sessions via `@auth0/nextjs-auth0`.
- `frontend/src/app/layout.tsx` obtains an Auth0 access token for authenticated users.
- `UserProvider` stores that bearer token in the frontend API client and syncs the authenticated user to the backend with `POST /users/sync`.
- The frontend API client sends `Authorization: Bearer <token>` on API requests.
- The backend `AuthGuard` validates the JWT against the Auth0 issuer, audience, and JWKS, then resolves the local user from `payload.sub`.
- `@AllowNewUser()` allows first-time user sync before the local user record exists.

Authorization on the backend is scope-based:

- `User.isSuperAdmin` bypasses project scope checks
- `@RequireScope(scope, entityType?)` protects endpoints
- `ProjectScopeGuard` resolves project ownership from route params or entity lookups

## Environment

### Root `.env`

`docker-compose.yml` reads the root `.env`. See `.env.example` for the current shape.

Key groups:

- General: `NODE_ENV`, `FRONTEND_PORT`, `BACKEND_PORT`, `FRONTEND_URL`
- Database: `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`
- Storage: `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION`
- AI: `GOOGLE_API_KEY`
- Jira / Confluence: `JIRA_BASE_URL`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`, `CONFLUENCE_BASE_URL`
- Frontend Auth0: `APP_BASE_URL`, `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`

### Frontend local env

For standalone frontend development, `frontend/.env.local` uses:

- `NEXT_PUBLIC_API_URL`

## Docker Compose Notes

Current `docker-compose.yml` includes:

- `postgres`
- `backend`
- `frontend`
- `docs-site`

Current compose facts:

- PostgreSQL uses `pgvector/pgvector:0.8.2-pg18-trixie`
- PostgreSQL is exposed on host port `5433`
- `frontend` bakes `NEXT_PUBLIC_API_URL` as a build arg
- `backend` expects S3 connectivity through the configured endpoint
- compose references an external network: `minio_minionetwork`

The frontend also rewrites `/docs` requests to the docs-site service.

## Documentation

Main docs live in:

- `docs/intro.md`
- `docs/backend/overview.md`
- `docs/backend/modules/ai-graph.md`
- `docs/frontend/overview.md`
- `docs/infrastructure.md`
- `docs/user-guide.md`

Agent-oriented repo guides:

- `AGENTS.md`
- `CLAUDE.md`
