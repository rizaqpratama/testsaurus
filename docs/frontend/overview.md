# Frontend Overview

**Framework**: Next.js 15 (App Router)  
**Styling**: Tailwind CSS + shadcn/ui  
**State**: Zustand  
**Editor**: CodeMirror 6  
**HTTP**: Custom fetch wrapper  
**Base URL**: `http://localhost:3000`

---

## Directory Structure

```
frontend/src/
├── app/                    # Next.js App Router pages and layouts
│   ├── layout.tsx          # Root layout: font, GlobalModals, auth sync
│   ├── page.tsx            # Root redirect
│   ├── GlobalModals.tsx    # Modal orchestration via Zustand
│   └── projects/[projectId]/
│       ├── layout.tsx      # Project layout with Sidebar
│       ├── page.tsx        # Dashboard redirect
│       ├── test-cases/     # TC list, new, detail, edit
│       ├── folders/[folderId]/
│       ├── test-runs/      # run list, new, detail
│       ├── embedded-scenarios/
│       ├── generation-profiles/
│       ├── knowledge/
│       └── members/
├── components/             # Reusable UI components (PascalCase)
│   ├── layout/             # Sidebar, TopBar
│   ├── projects/           # ProjectDashboard
│   ├── test-cases/         # ProjectTree, TestCaseForm, TestCaseDetail, MetadataEditor
│   ├── folders/            # FolderDetail, FolderForm
│   ├── test-runs/          # TestRunDetail, TestRunForm, TestRunList
│   ├── editor/             # GherkinEditor (CodeMirror)
│   ├── search/             # SearchDialog
│   ├── ai/                 # GenerateFromJiraModal
│   └── ui/                 # shadcn/ui primitives
├── lib/
│   ├── api/                # Typed API modules (per resource)
│   ├── gherkin.ts          # Gherkin parse/colorize/compile utilities
│   ├── useProjectScope.ts  # useHasScope hook
│   └── utils.ts            # General utilities (cn, etc.)
├── store/
│   └── index.ts            # Zustand store
├── types/
│   └── index.ts            # TypeScript interfaces for API resources
└── middleware.ts            # Next.js middleware (auth redirect)
```

---

## Routing (App Router)

| Route | Component | Purpose |
|---|---|---|
| `/` | — | Redirects to first project or project picker |
| `/projects/[projectId]` | `ProjectDashboard` | Stats, charts, recent activity |
| `/projects/[projectId]/test-cases` | `ProjectTree` | Folder tree + TC list |
| `/projects/[projectId]/test-cases/new` | `TestCaseForm` | Create TC (accepts `?folderId=`) |
| `/projects/[projectId]/test-cases/[id]` | `TestCaseDetail` | Read-only TC view |
| `/projects/[projectId]/test-cases/[id]/edit` | `TestCaseForm` | Edit TC |
| `/projects/[projectId]/folders/[folderId]` | `FolderDetail` | Folder page + import .feature |
| `/projects/[projectId]/test-runs` | Test run list | |
| `/projects/[projectId]/test-runs/new` | `TestRunForm` | |
| `/projects/[projectId]/test-runs/[runId]` | `TestRunDetail` | Step-by-step execution |
| `/projects/[projectId]/embedded-scenarios` | Embedded scenario list | |
| `/projects/[projectId]/generation-profiles` | AI generation profiles | |
| `/projects/[projectId]/knowledge` | Product knowledge base | |
| `/projects/[projectId]/members` | Project members (SuperAdmin) | |

---

## Key Components

### Sidebar (`layout/Sidebar.tsx`)
- Project picker dropdown
- Folder tree navigation (fetched from `/folders` tree API)
- All project nav items (Test Cases, Test Runs, Embedded Scenarios, etc.)
- Collapses via Zustand `sidebarCollapsed` state

### TopBar (`layout/TopBar.tsx`)
- Search trigger (Cmd+K) → opens `SearchDialog`
- User menu (profile, logout)

### SearchDialog (`search/SearchDialog.tsx`)
- Command-palette style search
- Matches `title`, `content`, `refId`, `folder.name`
- Scoped to active project by default; toggle for all-projects search
- Navigates to the matching TC or folder on selection

### GherkinEditor (`editor/GherkinEditor.tsx`)
- CodeMirror 6 with custom Gherkin language mode
- Syntax highlighting for `Feature`, `Scenario`, `Given`, `When`, `Then`, `And`, `But`, `@tags`, `#comments`, `|table|`, `"""docstring"""`
- Step autocomplete using the `GET /projects/:id/steps` API
- **Always imported with `dynamic(..., { ssr: false })`** — CodeMirror is browser-only

### TestCaseForm (`test-cases/TestCaseForm.tsx`)
- Dual mode: create and edit
- Inline folder creation (without navigating away)
- `GherkinEditor` for content field
- `MetadataEditor` for key-value pairs
- Tag multi-select
- AI generation via `GenerateFromJiraModal`

### TestCaseDetail (`test-cases/TestCaseDetail.tsx`)
- Read-only view of a test case
- Walks ancestor folder chain to display all inherited `Background:` Gherkin blocks above the scenario
- Shows metadata, tags, audit info (created/updated by)
- Similar test cases section (from `/similar` endpoint)

### TestRunDetail (`test-runs/TestRunDetail.tsx`)
- Step-by-step test execution interface
- Background Gherkin displayed above scenario steps (inherited from folder ancestors)
- Per-step status toggles
- Notes field per item
- Drag-and-drop file uploads (run-level and step-level)
- Post to Jira button

### GenerateFromJiraModal (`ai/GenerateFromJiraModal.tsx`)
- Enter raw AC text or a Jira ticket ID
- Select a Generation Profile
- Calls `/ai/generate` or `/ai/generate-from-jira`
- Shows proposed test cases with similarity warnings
- Import selected TC proposals to a chosen folder

---

## Gherkin Utilities (`lib/gherkin.ts`)

| Function | Description |
|---|---|
| `parseSteps(content)` | Extract step lines from Gherkin text |
| `colorizeStep(step)` | Return `{ keyword, colorClass, rest, indent }` for syntax coloring in read-only views |
| `compileScenarioOutline(content)` | Expand a Scenario Outline × Examples table into flat `CompiledScenario[]` |
| `injectTagsIntoContent(content, tags)` | Insert `@tag` lines before the first Scenario keyword |
| `parseFeatureFile(text)` | Parse a `.feature` file into `{ featureTitle, background, scenarios[] }` |

---

## Scope Checking (`lib/useProjectScope.ts`)

```ts
const canWrite = useHasScope('WRITE_TEST_CASES');
```

Returns `true` if the current user has the given scope in the active project **or** is a SuperAdmin. Used to conditionally render edit buttons, delete confirmations, etc. Scopes are loaded into the Zustand store from `GET /projects/:projectId/members/me`.

---

## Important Gotchas

1. **`useSearchParams` needs `<Suspense>`** — any component using `useSearchParams()` must be wrapped in a Suspense boundary in App Router.
2. **GherkinEditor is SSR-disabled** — always import with `dynamic(() => import(...), { ssr: false })`.
3. **Test case requires a folderId** — the create endpoint is `POST /folders/:folderId/test-cases`. The `?folderId=` query param pre-selects the folder in `TestCaseForm`.
