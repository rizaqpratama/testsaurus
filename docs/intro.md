# Testsaurus — Documentation

Testsaurus is a Gherkin-focused test case management platform with manual execution, AI-assisted generation, product knowledge retrieval, and project-scoped AI chat.

Current repo baseline:

- NestJS 11 backend
- Next.js 15 frontend
- Node.js 24+
- npm workspaces + Turbo
- PostgreSQL + pgvector
- Auth0 sessions on the frontend with Auth0 bearer JWT validation on the backend

## Current Workspace Notes

The repository is under active development. At the moment:

- root scripts run through Turbo
- backend and frontend documentation should reflect current code, not intended future design
- backend auth currently validates `Authorization: Bearer <token>` via Auth0 JWKS and resolves the local user from `payload.sub`
- some build and quality-gate issues are still open in the workspace

## Contents

### Core docs

| Document | Description |
|---|---|
| [Backend Overview](./backend/overview.md) | Bootstrap, modules, auth flow, runtime behavior |
| [Frontend Overview](./frontend/overview.md) | App Router structure, auth shell, major UI areas |
| [State Management](./frontend/state-management.md) | Zustand store and API client notes |
| [Infrastructure](./infrastructure.md) | Docker Compose, envs, ports, deployment-oriented wiring |
| [User Guide](./user-guide.md) | Product-facing usage guide |

### Backend module docs

| Document | Description |
|---|---|
| [Projects Module](./backend/modules/projects.md) | Project CRUD and dashboard stats |
| [Folders Module](./backend/modules/folders.md) | Folder tree and folder background behavior |
| [Test Cases Module](./backend/modules/test-cases.md) | CRUD, metadata, tags, search |
| [Test Runs Module](./backend/modules/test-runs.md) | Execution runs, items, artifacts, Jira posting |
| [Embedding Module](./backend/modules/embedding.md) | Vector embeddings and semantic search |
| [AI Generation Module](./backend/modules/ai-generation.md) | Gemini-backed proposal generation |
| [Product Knowledge Module](./backend/modules/product-knowledge.md) | Knowledge ingestion and retrieval |
| [Users Module](./backend/modules/users.md) | User sync, project members, roles |
| [Storage Module](./backend/modules/storage.md) | S3-compatible file storage |
| [Audit Log Module](./backend/modules/audit-log.md) | Audit history and actor lookups |
| [Jira Module](./backend/modules/jira.md) | Jira ticket fetch and comment flow |
| [Generation Profiles Module](./backend/modules/generation-profiles.md) | Project-specific AI guidance |
| [Tags Module](./backend/modules/tags.md) | Tag CRUD |
| [Common Guards](./backend/modules/common-guards.md) | Auth, scopes, project resolution |

## Source Of Truth

When docs and code disagree, treat these as primary:

1. `package.json` files for versions and scripts
2. controller files under `backend/src`
3. route files under `frontend/src/app`
4. `.env.example` and `docker-compose.yml` for environment wiring
