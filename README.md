# Testsaurus

A web-based test case management tool built around the Gherkin / Cucumber BDD workflow. Organize test cases in feature-file-style folders, run manual test executions with step-by-step tracking, and import existing `.feature` files directly.

---

## Features

- **Project dashboard** — test case counts by status/priority, pass-rate trend, coverage, tag breakdown, folder breakdown, team workload
- **Folder hierarchy** — mirrors the `.feature` file structure; each folder has a description and a **Background** block (shared preconditions for all scenarios inside)
- **Test cases** — Gherkin editor with syntax highlighting, tags, metadata, refId (TC-N), status and priority
- **Global search** — `Cmd+K` / `Ctrl+K` command palette; searches title, content, refId, and folder name
- **Test runs** — select test cases, assign testers, execute step-by-step with Pass / Fail / Skip per step, attach files to steps or the whole execution (drag-and-drop)
- **Import `.feature` files** — upload a `.feature` file into any folder; Background block and all Scenarios are parsed and created automatically

---

## Prerequisites

- Node.js 20+
- PostgreSQL 15+ running locally

---

## Setup

### 1. Database

Create the database and user:

```sql
CREATE USER testsaurus_dev WITH PASSWORD 'testsaurus_dev';
CREATE DATABASE testsaurus OWNER testsaurus_dev;
GRANT ALL ON SCHEMA public TO testsaurus_dev;
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

The backend ships with a working `.env` for local development — no changes needed if your Postgres instance matches the defaults:

```
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=testsaurus_dev
DB_PASSWORD=testsaurus_dev
DB_NAME=testsaurus
```

Copy and adjust if needed:

```bash
cp backend/.env.example backend/.env
```

### 4. Run

```bash
npm run dev
```

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:3001/api/v1 |

The database schema is created automatically on first start (`synchronize: true`).

---

## Project Structure

```
testsaurus/
├── backend/                    # NestJS 10 REST API
│   ├── src/
│   │   ├── database/           # TypeORM connection + entity registry
│   │   ├── projects/           # Projects + dashboard stats
│   │   ├── folders/            # Folder tree (description, background)
│   │   ├── test-cases/         # Test cases, metadata, tags
│   │   ├── tags/               # Project-scoped tags
│   │   └── test-runs/          # Test runs, items, artifacts
│   └── uploads/                # Uploaded artifacts (served as static files)
│
├── frontend/                   # Next.js 15 (App Router)
│   └── src/
│       ├── app/                # Pages / routes
│       ├── components/         # UI components
│       │   ├── editor/         # CodeMirror Gherkin editor
│       │   ├── folders/        # FolderDetail, FolderForm
│       │   ├── layout/         # Sidebar, TopBar
│       │   ├── projects/       # ProjectDashboard, ProjectForm
│       │   ├── search/         # SearchDialog (Cmd+K)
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
| Database | PostgreSQL |
| Frontend framework | Next.js 15 (App Router) |
| Styling | Tailwind CSS |
| State management | Zustand |
| Gherkin editor | CodeMirror 6 |
| Validation | class-validator + class-transformer |

---

## Data Model (summary)

```
Project
  └── Folder (tree, self-referential)
        background: Gherkin text (Cucumber Background concept)
        └── TestCase
              content: Gherkin scenario text
              → tags, metadata (key-value)

TestRun
  └── TestRunItem  (one per TestCase)
        stepStatuses: JSON  (per-step pass/fail/skip)
        └── TestRunArtifact  (files, attached to item or specific step)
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
