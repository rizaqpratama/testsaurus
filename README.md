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

make backend-migrate   # Flyway; requires DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD
npm run db:migrate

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
- Database: `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` (API/compose). Flyway uses `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.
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

Compose is split into two projects so that redeploying the application never
restarts the database:

| File | Project | Services |
|---|---|---|
| `docker-compose.data.yml` | `testsaurus-data` | `postgres` |
| `docker-compose.yml` | `testsaurus` | `backend`, `frontend`, `fumadocs` |

One-time host setup, then start data first:

```bash
docker network create testsaurus_net            # shared by both projects
docker volume  create testsaurus_postgres_data  # new hosts only — see below

docker compose -f docker-compose.data.yml up -d
make backend-migrate    # Flyway; empty volumes need V1, existing DBs need make backend-baseline first
docker compose up -d --build
```

Both names are overridable per environment, so one checkout serves dev and
production unmodified — set `SHARED_NETWORK` (e.g. `testsaurus_dev_net`) and
`POSTGRES_VOLUME` in `.env`. `SHARED_NETWORK` must be the same value for both
stacks; a mismatch silently places them on separate networks where `postgres`
stops resolving.

Current compose facts:

- PostgreSQL uses `pgvector/pgvector:0.8.2-pg18-trixie`
- `frontend` bakes `NEXT_PUBLIC_API_URL` as a build arg
- `backend` expects S3 connectivity through the configured endpoint
- both projects use the external network `testsaurus_net` as their `default`;
  `backend` additionally joins `minio_minionetwork`
- MinIO is not in either file — it already runs separately and is reached over
  `minio_minionetwork`

**The database volume is `external: true`.** Compose never auto-creates an
external volume, so a wrong or missing name fails loudly at startup instead of
silently creating an empty one and letting Postgres initialise a blank database
behind a healthy-looking stack. On an existing host, check the real name with
`docker volume ls` before the first split run — the pre-split name derived from
the compose project, which derived from the checkout directory. Override it with
`POSTGRES_VOLUME` if it differs.

Because the two stacks are separate projects, `depends_on` cannot span them: the
app stack cannot wait for the database to be healthy, and the backend restarts
until it can connect. The API no longer applies schema at boot — run
`make backend-migrate` against a reachable Postgres before serving traffic.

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
