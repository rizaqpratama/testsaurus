# Frontend Overview

**Framework**: Next.js 15 App Router  
**Runtime**: React 19  
**State**: Zustand  
**Styling**: Tailwind CSS  
**Auth**: Auth0 session handling in Next.js, backend bridge via `X-User-Sub`

## Directory Structure

```text
frontend/src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── GlobalModals.tsx
│   ├── admin/
│   ├── projects/
│   └── settings/
├── components/
│   ├── ai/
│   ├── editor/
│   ├── embedded-scenarios/
│   ├── folders/
│   ├── layout/
│   ├── projects/
│   ├── providers/
│   ├── search/
│   ├── settings/
│   ├── test-cases/
│   ├── test-runs/
│   └── ui/
├── lib/
│   ├── api/
│   ├── auth0.ts
│   ├── gherkin.ts
│   ├── scopes.ts
│   ├── useProjectScope.ts
│   └── utils.ts
├── store/
└── types/
```

## Main Routes

| Route | Purpose |
|---|---|
| `/` | root app entry |
| `/projects` | project list |
| `/projects/[projectId]` | dashboard |
| `/projects/[projectId]/test-cases` | tree/list view |
| `/projects/[projectId]/test-cases/new` | create test case |
| `/projects/[projectId]/test-cases/[testCaseId]` | test case detail |
| `/projects/[projectId]/test-cases/[testCaseId]/edit` | edit test case |
| `/projects/[projectId]/folders/[folderId]` | folder detail |
| `/projects/[projectId]/test-runs` | test run list |
| `/projects/[projectId]/test-runs/new` | create run |
| `/projects/[projectId]/test-runs/[runId]` | execution view |
| `/projects/[projectId]/embedded-scenarios` | embedded scenario management |
| `/projects/[projectId]/generation-profiles` | AI generation profiles |
| `/projects/[projectId]/knowledge` | product knowledge docs |
| `/projects/[projectId]/members` | project member management |
| `/admin/users` | global user administration |
| `/admin/roles` | global role administration |
| `/settings` | Jira / Confluence settings |

## App Shell

`frontend/src/app/layout.tsx` currently:

- loads the Auth0 session server-side
- mounts `UserProvider` when a session exists
- waits for backend user sync through `UserGate`
- renders `Sidebar`, `TopBar`, `TabBar`, and `ContentArea`
- mounts `GlobalModals`
- mounts `AiAssistantPanelLoader` for authenticated users

## Auth Flow

Current frontend auth behavior:

1. Next.js middleware uses Auth0 session helpers
2. layout reads the current session with `auth0.getSession()`
3. `UserProvider` calls `usersApi.sync({ sub, email, name, picture })`
4. API client stores the user `sub` in memory
5. API calls forward `X-User-Sub`

This matches the current code even though the backend Swagger setup still advertises bearer auth.

## Key Components

| Component | Purpose |
|---|---|
| `Sidebar` | project navigation, folder tree, major navigation links |
| `TopBar` | search trigger and user controls |
| `TabBar` | open-tab navigation |
| `ContentArea` | main page container with split-view support |
| `ProjectDashboard` | project stats UI |
| `ProjectTree` | folder and test case hierarchy |
| `TestCaseForm` | create/edit test cases |
| `TestCaseDetail` | read-only test case detail |
| `FolderDetail` | folder description, background, import actions |
| `TestRunDetail` | step-by-step execution UI |
| `GenerateFromJiraModal` | AI proposal workflow |
| `AiAssistantPanel` | project-scoped AI chat |

## Important Behaviors

- `GherkinEditor` must be dynamically imported with `ssr: false`
- `useSearchParams()` consumers need `Suspense`
- folder background content is displayed alongside test case detail and test execution
- embedded scenarios are managed as test cases with `isEmbedded = true`
- AI assistant can return references, knowledge references, folder options, proposal payloads, and pending test run payloads
