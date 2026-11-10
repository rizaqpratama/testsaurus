---
title: Introduction
description: Overview of Testsaurus and links to core documentation.
---

# Testsaurus - Documentation

Testsaurus is a Gherkin-focused test case management platform with manual execution, AI-assisted generation, product knowledge retrieval, and project-scoped AI chat.

Current repo baseline:

- NestJS 11 backend
- Next.js 16 frontend
- Node.js 24+
- Yarn workspaces + Turbo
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
| [AI Chat Architecture](./backend/architecture/ai-chat-architecture.md) | End-to-end AI chat component and stream/interrupt-resume architecture |
| [Frontend Overview](./frontend/overview.md) | App Router structure, auth shell, major UI areas |
| [State Management](./frontend/state-management.md) | Zustand store and API client notes |
| [Infrastructure](./infrastructure.md) | Docker Compose, envs, ports, deployment-oriented wiring |
| [User Guide](./user-guide.md) | Product-facing usage guide |

### Backend module docs

| Document | Description |
|---|---|
| [AI Chat Module](./backend/modules/ai-chat.md) | Project-scoped AI chat with streaming and tool use |
| [AI Generation Module](./backend/modules/ai-generation.md) | Gemini-backed proposal generation |
| [AI Graph Module](./backend/modules/ai-graph.md) | LangGraph orchestration for chat and generation |
| [Audit Log Module](./backend/modules/audit-log.md) | Audit history and actor lookups |
| [Common Guards](./backend/modules/common-guards.md) | Auth, scopes, project resolution |
| [Cucumber Import Module](./backend/modules/cucumber-import.md) | Cucumber Studio migration bridge |
| [Embedding Module](./backend/modules/embedding.md) | Vector embeddings and semantic search |
| [Folders Module](./backend/modules/folders.md) | Folder tree and folder background behavior |
| [Generation Profiles Module](./backend/modules/generation-profiles.md) | Project-specific AI guidance |
| [Jira Module](./backend/modules/jira.md) | Jira ticket fetch and comment flow |
| [LLM Model Cards Module](./backend/modules/llm-model-cards.md) | System and personal BYOK model configuration |
| [Product Knowledge Module](./backend/modules/product-knowledge.md) | Knowledge ingestion and retrieval |
| [Project Backups Module](./backend/modules/project-backups.md) | Backup and restore project data |
| [Projects Module](./backend/modules/projects.md) | Project CRUD and dashboard stats |
| [Prompt Templates Module](./backend/modules/prompt-templates.md) | Admin-managed prompt versioning |
| [Roles Module](./backend/modules/roles.md) | RBAC roles and scopes |
| [Scheduler Module](./backend/modules/scheduler.md) | Cron-based scheduled execution |
| [Storage Module](./backend/modules/storage.md) | S3-compatible file storage |
| [Tags Module](./backend/modules/tags.md) | Tag CRUD |
| [Test Cases Module](./backend/modules/test-cases.md) | CRUD, metadata, tags, search |
| [Test Runs Module](./backend/modules/test-runs.md) | Execution runs, items, artifacts, Jira posting |
| [Test Suites Module](./backend/modules/test-suites.md) | Folder grouping and GitHub workflow integration |
| [Users Module](./backend/modules/users.md) | User sync, project members, roles |

## Source Of Truth

When docs and code disagree, treat these as primary:

1. `package.json` files for versions and scripts
2. controller files under `backend/src`
3. route files under `frontend/src/app`
4. `.env.example` and `docker-compose.yml` for environment wiring
