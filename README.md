# Testsaurus

A web-based test case management tool built around the Gherkin / Cucumber BDD workflow. Organize test cases in feature-file-style folders, run manual test executions with step-by-step tracking, and generate test cases from requirements using AI.

---

## Features

- **Project dashboard** — test case counts by status/priority, pass-rate trend, coverage, tag breakdown, folder breakdown, team workload
- **Folder hierarchy** — mirrors the `.feature` file structure; each folder has a description and a **Background** block (shared preconditions for all scenarios inside)
- **Test cases** — Gherkin editor with syntax highlighting, datatable rendering, tags, metadata, refId (TC-N), status and priority
- **Global search** — `Cmd+K` / `Ctrl+K` command palette; searches title, content, refId, and folder name
- **Test runs** — select test cases, assign testers, execute step-by-step with Pass / Fail / Skip per step, attach files to steps or the whole execution (drag-and-drop)
- **Import `.feature` files** — upload a `.feature` file into any folder; Background block and all Scenarios are parsed and created automatically
- **Embedded scenarios** — reusable Gherkin snippets referenced via `When call("name")` in other test cases; expanded inline in the detail and execution views
- **AI generation** — generate Gherkin test cases from a Jira ticket ID or raw acceptance criteria text; uses Gemini Flash 2.5
- **AI assistant (chat)** — conversational AI assistant scoped to a project; supports multi-turn sessions and optional test case context
- **Product knowledge (RAG)** — upload documents, Confluence pages, or plain text; top relevant chunks are automatically injected into the AI generation prompt
- **Generation profiles** — save plain-text writing guidelines (tone, naming conventions, etc.) and select one per generation request
- **Semantic similarity** — test cases are embedded with `gemini-embedding-001`; similar cases are surfaced on the detail page and duplicate warnings are shown during save
- **Roles & scopes** — fine-grained per-project access control; roles carry a set of scopes that gate individual API endpoints

---

## Prerequisites

### Local development
- Node.js 20+
- PostgreSQL 15+ with the [pgvector](https://github.com/pgvector/pgvector) extension
- An S3-compatible service (e.g. MinIO) for file storage

### Docker (production / staging)
- Docker and Docker Compose
- An S3-compatible service accessible from the containers
- An [Auth0](https://auth0.com) application (for authentication)

---

## Setup

### Option A — Local development

#### 1. Database

Create the database and user, then enable the pgvector extension:

```sql
CREATE USER testsaurus_dev WITH PASSWORD 'testsaurus_dev';
CREATE DATABASE testsaurus OWNER testsaurus_dev;
GRANT ALL ON SCHEMA public TO testsaurus_dev;
\c testsaurus
CREATE EXTENSION IF NOT EXISTS vector;
```

#### 2. Install dependencies

```bash
npm install
```

#### 3. Configure environment

```bash
cp backend/.env.example backend/.env
```

Key variables:

| Variable | Default | Description |
|---|---|---|
| `DB_*` | see `.env.example` | PostgreSQL connection |
| `S3_ENDPOINT` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` / `S3_BUCKET` | — | S3-compatible file storage |
| `GOOGLE_API_KEY` | _(empty)_ | Enables AI generation and semantic search |
| `JIRA_BASE_URL` / `JIRA_USER_EMAIL` / `JIRA_API_TOKEN` | _(empty)_ | Jira/Confluence integration |
| `CONFLUENCE_BASE_URL` | _(falls back to `JIRA_BASE_URL`)_ | Confluence base URL if different from Jira |

#### 4. Run

```bash
npm run dev
```

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:3001/api/v1 |

The database schema is created automatically on first start (`synchronize: true`).

---

### Option B — Docker Compose

The `docker-compose.yml` runs PostgreSQL (with pgvector), the backend, and the frontend. S3 storage must be provided externally.

#### 1. Configure `.env` in the project root

A `.env` file is already provided. Fill in the required values:

| Variable | Required | Description |
|---|---|---|
| `FRONTEND_URL` | yes | Public URL of the frontend (used for CORS) |
| `S3_ENDPOINT` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` / `S3_BUCKET` | yes | S3-compatible file storage |
| `AUTH0_SECRET` / `AUTH0_ISSUER_BASE_URL` / `AUTH0_CLIENT_ID` / `AUTH0_CLIENT_SECRET` | yes | Auth0 application credentials |
| `AUTH0_BASE_URL` | yes | Public URL of the frontend (Auth0 callback base) |
| `GOOGLE_API_KEY` | no | Enables AI generation and semantic search |
| `JIRA_BASE_URL` / `JIRA_USER_EMAIL` / `JIRA_API_TOKEN` | no | Jira/Confluence integration |

The `NEXT_PUBLIC_API_URL` build arg is hardcoded in `docker-compose.yml` — edit it there if your backend URL differs.

#### 2. Start

```bash
docker compose up -d
```

---

## Project Structure

```
testsaurus/
├── backend/                    # NestJS 10 REST API
│   ├── src/
│   │   ├── database/           # TypeORM connection + entity registry
│   │   ├── common/             # Guards, decorators, interceptors, filters
│   │   ├── projects/           # Projects + dashboard stats
│   │   ├── folders/            # Folder tree (description, background)
│   │   ├── test-cases/         # Test cases, metadata, tags, embeddings
│   │   ├── metadata/           # TestCase key-value metadata
│   │   ├── tags/               # Project-scoped tags
│   │   ├── test-runs/          # Test runs, items, artifacts
│   │   ├── users/              # Users, project members, roles
│   │   ├── roles/              # Role definitions with scope arrays
│   │   ├── ai-generation/      # Gemini-powered test case generation
│   │   ├── ai-chat/            # Conversational AI assistant (sessions + messages)
│   │   ├── generation-profiles/# Writing guidelines for AI generation
│   │   ├── product-knowledge/  # Document ingestion + RAG chunks
│   │   ├── embedding/          # Shared embedding service (pgvector)
│   │   ├── jira/               # Jira/Confluence API integration
│   │   ├── storage/            # S3-compatible file storage service
│   │   └── audit-log/          # Audit trail
│   └── uploads/                # Uploaded artifacts (served as static files in dev)
│
├── frontend/                   # Next.js 15 (App Router)
│   └── src/
│       ├── app/                # Pages / routes
│       ├── components/         # UI components
│       │   ├── ai/             # GenerateFromJiraModal
│       │   ├── editor/         # CodeMirror Gherkin editor
│       │   ├── embedded-scenarios/ # EmbeddedScenarioForm
│       │   ├── folders/        # FolderDetail, FolderForm
│       │   ├── layout/         # Sidebar, TopBar
│       │   ├── projects/       # ProjectDashboard, ProjectForm
│       │   ├── search/         # SearchDialog (Cmd+K)
│       │   ├── settings/       # JiraSettingsForm, ConfluenceSettingsForm
│       │   ├── test-cases/     # TestCaseDetail, TestCaseForm, …
│       │   ├── test-runs/      # TestRunDetail, TestRunForm, …
│       │   └── ui/             # Shared primitives (Button, Badge, Dialog, …)
│       ├── lib/
│       │   ├── api/            # Typed API clients
│       │   └── gherkin.ts      # Gherkin parsing utilities
│       ├── store/              # Zustand global state
│       └── types/              # Shared TypeScript interfaces
│
└── package.json                # npm workspaces root
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend framework | NestJS 10 |
| ORM | TypeORM 0.3 |
| Database | PostgreSQL + pgvector |
| Frontend framework | Next.js 15 (App Router) |
| Styling | Tailwind CSS |
| State management | Zustand |
| Gherkin editor | CodeMirror 6 |
| Validation | class-validator + class-transformer |
| AI / Embeddings | Google Gemini (`gemini-2.5-flash`, `gemini-embedding-001`) |
| File storage | S3-compatible (MinIO in dev) |

---

## Data Model (summary)

```
Project
  └── Folder (tree, self-referential)
        background: Gherkin text (Cucumber Background concept)
        └── TestCase
              content: Gherkin scenario text
              isEmbedded: true for reusable embedded scenarios
              → tags, metadata (key-value)
              → embedding (pgvector, 768-dim)

TestRun
  └── TestRunItem  (one per TestCase)
        stepStatuses: JSON  (per-step pass/fail/skip)
        └── TestRunArtifact  (files, attached to item or specific step)

KnowledgeDocument
  └── KnowledgeChunk  (1500-char chunks, pgvector embeddings)

User → ProjectMember → Role (scopes[])
GenerationProfile  (plain-text writing guidelines per project)
```

---

## Key Concepts

### Folder = Feature file
A folder represents a Cucumber `.feature` file. Its **Background** field stores Gherkin preconditions that logically apply to all scenarios (test cases) inside it. When viewing a test case, the nearest ancestor background is shown automatically.

### Test case = Scenario
Each test case stores a single Gherkin `Scenario` or `Scenario Outline` block. The `content` field is plain Gherkin text edited with syntax highlighting.

### Import `.feature`
On any folder detail page, click **Import .feature** to upload an existing feature file. The parser extracts the `Background:` block (saved to the folder) and creates one test case per `Scenario:` / `Scenario Outline:`.

### Manual test execution
A test run selects a set of test cases and lets testers execute them step by step. For each test case, the execution view merges the folder Background steps with the Scenario steps and lets the tester mark each step as Pass, Fail, or Skip. The overall item status is auto-derived. Files can be attached to individual steps or to the overall execution via drag-and-drop.

### Embedded scenarios
Test cases with `isEmbedded = true` are reusable Gherkin snippets. Reference them in any other test case with `When call("scenario title")`. The detail view and execution view expand the call inline. Embedded scenarios are excluded from semantic similarity search.

### AI generation
Open the generation modal (`✦` button or Jira icon in the toolbar), paste acceptance criteria text or enter a Jira ticket ID, optionally pick a generation profile, and Testsaurus generates a set of Gherkin scenarios. The pipeline retrieves the top-3 most relevant product knowledge chunks (RAG) and a sample of existing test cases to guide the model. Requires `GOOGLE_API_KEY`.

### Product knowledge
Upload `.pdf` / `.txt` files, paste plain text, or import a Confluence page. Documents are split into overlapping 1500-character chunks and embedded with `gemini-embedding-001`. During AI generation the most relevant chunks are automatically retrieved and injected as context — no manual selection needed.

### Roles & scopes
Each project member has one or more roles. A role carries a list of scopes (e.g. `WRITE_TEST_CASES`, `READ_TEST_RUNS`). API endpoints are guarded by `@RequireScope`. SuperAdmin users bypass all scope checks.

### AI assistant (chat)
Each project has a multi-turn conversational AI assistant. Users create sessions and send messages; the backend uses Gemini to answer questions about the project's test cases. An optional `context.testCaseId` parameter scopes the conversation to a specific test case.
