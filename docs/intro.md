# Testsaurus — Documentation

Web-based test case management system with AI-assisted generation, built on NestJS 10 (backend) and Next.js 15 (frontend), powered by PostgreSQL + pgvector.

## Contents

### Backend
| Document | Description |
|---|---|
| [Backend Overview](./backend/overview.md) | Architecture, bootstrap, global middleware |
| [Projects Module](./backend/modules/projects.md) | Project CRUD, stats, caching |
| [Folders Module](./backend/modules/folders.md) | Folder tree, Background Gherkin |
| [Test Cases Module](./backend/modules/test-cases.md) | Test case CRUD, metadata, tags, search |
| [Test Runs Module](./backend/modules/test-runs.md) | Execution runs, step statuses, artifact uploads |
| [Embedding Module](./backend/modules/embedding.md) | pgvector embeddings, hybrid search, MMR rerankng |
| [AI Generation Module](./backend/modules/ai-generation.md) | Gemini-powered test case generation |
| [Product Knowledge Module](./backend/modules/product-knowledge.md) | RAG knowledge base (text, file, Confluence) |
| [Users & Auth Module](./backend/modules/users.md) | User sync, project membership, roles & scopes |
| [Storage Module](./backend/modules/storage.md) | S3-compatible file storage |
| [Audit Log Module](./backend/modules/audit-log.md) | Change history for entities |
| [Jira Module](./backend/modules/jira.md) | Jira ticket fetch and comment posting |
| [Generation Profiles Module](./backend/modules/generation-profiles.md) | AI generation guidelines per project |
| [Tags Module](./backend/modules/tags.md) | Tag CRUD per project |
| [Common: Guards & Scopes](./backend/modules/common-guards.md) | AuthGuard, SuperAdminGuard, ProjectScopeGuard |

### Frontend
| Document | Description |
|---|---|
| [Frontend Overview](./frontend/overview.md) | App Router structure, design system, API layer |
| [State Management](./frontend/state-management.md) | Zustand store |
| [API Client](./frontend/api-client.md) | Typed API wrapper modules |
| [Key Components](./frontend/components.md) | Sidebar, TestCaseForm, GherkinEditor, etc. |

### Infrastructure
| Document | Description |
|---|---|
| [Infrastructure](./infrastructure.md) | Docker Compose, Nginx, environment variables |
