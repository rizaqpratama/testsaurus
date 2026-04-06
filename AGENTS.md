# Testsaurus — Project Guide

Testsaurus is a workspace-based QA platform for Gherkin test case management, manual execution, AI-assisted generation, product knowledge retrieval, and project-scoped AI chat.

## Snapshot

- Backend: NestJS 11
- Frontend: Next.js 15 App Router
- Runtime: Node.js 24+
- Monorepo: npm workspaces + Turbo
- Database: PostgreSQL + pgvector
- Shared package: `shared/`
- Docs site: `docs-site/`

## Commands

```bash
npm run dev
npm run build
npm run test

npm run dev:backend
npm run dev:frontend
npm run dev:docs
```

## Current Repo State

- Root scripts are Turbo-based, not `concurrently`-based.
- Backend runtime is NestJS 11, not NestJS 10.
- Frontend auth uses Auth0 sessions and backend auth validates Auth0 bearer JWTs.
- `shared/` exists as a workspace package for common types.
- The repo currently has known build/test gaps around shared package resolution, frontend type exports, and frontend test/lint coverage.

## Backend

### Global behavior

- API prefix: `/api/v1`
- Swagger: `/api/docs`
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
- Backend `AuthGuard` validates the JWT using Auth0 JWKS, stores the JWT payload on the request, and loads the local user via `UsersService.findByAuth0Sub(payload.sub)`
- `@AllowNewUser()` is used for first-time sync so a user can be created before normal guarded access

### Major backend modules

- `projects`
- `folders`
- `test-cases`
- `test-runs`
- `users`
- `roles`
- `tags`
- `generation-profiles`
- `product-knowledge`
- `embedding`
- `ai-generation`
- `ai-chat`
- `cucumber-import`
- `jira`
- `audit-log`
- `storage`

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
- `/projects/[projectId]/members`
- `/admin/users`
- `/admin/roles`
- `/settings`

### Frontend architecture notes

- App shell is built in `frontend/src/app/layout.tsx`
- `UserProvider` performs backend user sync
- `UserGate` waits for `userReady`
- Zustand store includes tabs and split-view state in addition to project/modal state
- `GherkinEditor` is client-only
- `useSearchParams` consumers still need `Suspense`
- `/docs` is rewritten through the frontend to `docs-site`

## Infrastructure

Current `docker-compose.yml` includes:

- `postgres`
- `backend`
- `frontend`
- `docs-site`

Current compose-specific facts:

- PostgreSQL host port is `5433`
- PostgreSQL image is `pgvector/pgvector:0.8.2-pg18-trixie`
- compose expects external network `minio_minionetwork`
- frontend image build bakes `NEXT_PUBLIC_API_URL`
