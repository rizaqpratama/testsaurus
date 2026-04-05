# Testsaurus — Claude Code Guide

Testsaurus is a Turbo-based monorepo for Gherkin test management, manual test execution, AI generation, and product knowledge retrieval.

## Current Platform State

| Area | Current state |
|---|---|
| Monorepo | npm workspaces + Turbo |
| Node | 24+ |
| Backend | NestJS 11 |
| Frontend | Next.js 15 + React 19 |
| Shared package | `@testsaurus/shared` in `shared/` |
| Docs | markdown in `docs/`, Docusaurus app in `docs-site/` |

## Commands

```bash
npm run dev
npm run build
npm run test

npm run dev:backend
npm run dev:frontend
npm run dev:docs
```

## Known Current Gaps

- Backend build/test currently depends on unresolved `@testsaurus/shared` packaging.
- Frontend production build currently fails on a type-export issue around `@/types`.
- Frontend tests are still a placeholder.
- Frontend linting is not fully configured.

## Backend Summary

- API base: `/api/v1`
- Swagger: `/api/docs`
- Response shape: `{ data, meta }`
- Global validation/interceptor/filter stack is enabled
- Current backend auth resolves the user from `X-User-Sub`
- `ProjectScopeGuard` enforces scope-based authorization

## Frontend Summary

- Auth0 session handling lives in middleware and app layout
- `UserProvider` syncs the Auth0 user to the backend
- `UserGate` blocks app rendering until sync completes
- Zustand store includes project state, modal state, tabs, and split view
- `GherkinEditor` must stay SSR-disabled

## Infrastructure Notes

Current `docker-compose.yml`:

- runs `postgres`, `backend`, `frontend`, and `docs-site`
- uses PostgreSQL host port `5433`
- depends on external network `minio_minionetwork`
- bakes `NEXT_PUBLIC_API_URL` into the frontend build
