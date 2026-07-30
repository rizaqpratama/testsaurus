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
| Docs site | Fumadocs in `fumadocs/` (Next.js 16) |
| MCP server | `mcp-server/` (`@testsaurus/mcp-server`) |
| E2E harness | `e2e/` (Playwright + Testcontainers; not an npm workspace) |
| Auth | Auth0 sessions on the frontend, Auth0 bearer JWT validation on the backend, API keys for automation |
| AI | LangGraph orchestration + configurable LLM model cards (system + BYOK) |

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
├── conf/            nginx configs
└── docker-compose.yml
```

## Scripts

Root scripts are Turbo-powered:

```bash
npm run dev              # turbo dev
npm run build            # turbo build
npm run test             # turbo test
npm run typecheck        # backend, frontend, shared, mcp-server

npm run dev:backend
npm run dev:frontend
npm run dev:docs         # fumadocs dev server (port 3006)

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
npm test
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

## Current Workspace Status

The repository is active but not fully green at the moment:

- `shared/` is the canonical home for cross-workspace domain types; scope enums in backend and frontend must stay in sync.
- E2E harness scaffolding exists under `e2e/` with `compose.e2e.yml`; browser flows are still being added (smoke spec is currently skipped).
- `frontend` still has type-export and build-coverage gaps.
- `frontend` test and lint coverage are incomplete.

These are current repository facts, not intended production-state guarantees.

## Core Features

- Projects, test suites, and nested folders for organizing Gherkin test cases
- Folder-level `Background` support inherited by descendant test cases
- Test case metadata, tags, status, and priority
- Embedded scenarios (`isEmbedded`) for reusable Gherkin snippets
- Manual and automated test runs with per-step execution state and attachments
- GitHub workflow and Bamboo plan integration for automated runs and result ingest
- Jira comment posting from test run items
- Product knowledge ingestion from text, files, and Confluence
- AI generation from raw acceptance criteria or Jira tickets (LangGraph workflows)
- Project-scoped AI chat with session history, references, and proposal payloads
- Semantic similarity search and re-embedding support
- Roles, scopes, project membership, super-admin behavior, and user API keys
- Project backup and restore
- Audit log for key entity changes
- Cucumber Studio import (temporary migration path)

## Authentication And Authorization

Current auth is split across frontend and backend:

- The frontend uses Auth0 sessions via `@auth0/nextjs-auth0`.
- `frontend/src/app/layout.tsx` obtains an Auth0 access token for authenticated users.
- `UserProvider` stores that bearer token in the frontend API client and syncs the authenticated user to the backend with `POST /users/sync`.
- The frontend API client sends `Authorization: Bearer <token>` on API requests.
- The backend `AuthGuard` validates the JWT against the Auth0 issuer, audience, and JWKS, then resolves the local user from `payload.sub`.
- `@AllowNewUser()` allows first-time user sync before the local user record exists.
- `ApiKeyGuard` accepts `X-API-Key` for automation; when valid, JWT validation is skipped.
- User API keys are managed under `/settings/api-keys` with selected project scopes.

Failed logins are handled in the frontend rather than by the Auth0 SDK default:

- An `onCallback` hook in `frontend/src/lib/auth0.ts` redirects callback errors to `/auth/error`, and restricts the success-path `returnTo` to same-origin paths.
- `/auth/error` explains the failure (for example `access_denied` when an Auth0 Action rejects an account outside the approved domains) and offers a retry.
- `/auth/reset` expires the Auth0 session, chunked-session, transaction, and legacy `appSession` cookies, then redirects to `/auth/logout` so the Auth0-side session is dropped and the next login shows a fresh form.
- `frontend/src/proxy.ts` lets `/auth/*` and `/docs` through without a session; every other path redirects to `/auth/login`.

Authorization on the backend is scope-based:

- `User.isSuperAdmin` bypasses project scope checks
- `@RequireScope(scope, entityType?)` protects endpoints
- `ProjectScopeGuard` resolves project ownership from route params or entity lookups
- Canonical scope definitions live in `backend/src/common/scopes.ts`

## Environment

### Root `.env`

`docker-compose.yml` reads the root `.env`. See `.env.example` for the current shape.

Key groups:

- General: `NODE_ENV`, `FRONTEND_PORT`, `BACKEND_PORT`, `FRONTEND_URL`
- Database: `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`
- Storage: `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION`
- AI / LLM: `GOOGLE_API_KEY`, `LLM_CREDENTIALS_ENCRYPTION_KEY`, provider keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, etc.)
- Jira / Confluence / Bamboo / GitHub: integration URLs and tokens (see `.env.example`)
- Auth0: `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`
- Frontend: `APP_BASE_URL`, `NEXT_PUBLIC_API_URL`

### Frontend local env

For standalone frontend development, `frontend/.env.local` uses:

- `NEXT_PUBLIC_API_URL`
- `DOCS_URL` (optional; defaults to `http://localhost:3006` for `/docs` rewrites)

## Docker Compose Notes

Current `docker-compose.yml` includes:

- `postgres`
- `backend`
- `frontend`
- `fumadocs`

Current compose facts:

- PostgreSQL uses `pgvector/pgvector:0.8.2-pg18-trixie`
- PostgreSQL is exposed on host port `5433`
- `frontend` bakes `NEXT_PUBLIC_API_URL` as a build arg
- `backend` expects S3 connectivity through the configured endpoint
- compose references an external network: `minio_minionetwork`

The frontend rewrites `/docs` requests to the Fumadocs server (`DOCS_URL`, default `http://localhost:3006`).

## E2E Release Gate

`e2e/` runs Playwright against an ephemeral stack defined in `compose.e2e.yml`, started and torn down by Testcontainers. Each run includes real frontend, backend, PostgreSQL, MinIO, and lightweight fakes for Auth0 and Jira.

Design reference: `docs/superpowers/specs/2026-06-03-e2e-testcontainers-release-gate-design.md`

## Documentation

Main docs live in:

- `docs/intro.md`
- `docs/backend/overview.md`
- `docs/backend/modules/ai-graph.md`
- `docs/frontend/overview.md`
- `docs/infrastructure.md`
- `docs/user-guide.md`

Agent-oriented repo guide:

- `AGENTS.md`
