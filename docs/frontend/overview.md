# Frontend Overview

**Framework**: Next.js 15 App Router  
**Runtime**: React 19  
**State**: Zustand  
**Styling**: Tailwind CSS  
**Auth**: Auth0 session handling in Next.js, backend API access via Auth0 bearer tokens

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
| `/projects/[projectId]/cucumber-import` | import Cucumber Studio scenarios into the project |
| `/projects/[projectId]/test-cases` | tree/list view |
| `/projects/[projectId]/test-cases/new` | create test case |
| `/projects/[projectId]/test-cases/[testCaseId]` | test case detail |
| `/projects/[projectId]/test-cases/[testCaseId]/edit` | edit test case |
| `/projects/[projectId]/folders/[folderId]` | folder detail |
| `/projects/[projectId]/test-runs` | test run list |
| `/projects/[projectId]/test-runs/new` | create run |
| `/projects/[projectId]/test-runs/[runId]` | execution view |
| `/projects/[projectId]/test-runs/[runId]/test-cases/[testCaseId]` | focused execution/detail view for a run item |
| `/projects/[projectId]/embedded-scenarios` | embedded scenario management |
| `/projects/[projectId]/embedded-scenarios/new` | create embedded scenario |
| `/projects/[projectId]/embedded-scenarios/[id]` | embedded scenario detail |
| `/projects/[projectId]/embedded-scenarios/[id]/edit` | edit embedded scenario |
| `/projects/[projectId]/generation-profiles` | AI generation profiles |
| `/projects/[projectId]/knowledge` | product knowledge docs |
| `/projects/[projectId]/knowledge/[id]` | product knowledge document detail |
| `/projects/[projectId]/members` | project member management |
| `/projects/[projectId]/settings` | project settings and member administration |
| `/admin/users` | global user administration |
| `/admin/roles` | global role administration |
| `/settings` | profile, appearance, Jira, and Confluence settings |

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
3. layout requests an Auth0 access token with `auth0.getAccessToken({ audience: process.env.AUTH0_AUDIENCE })`
4. `UserProvider` stores that token in the frontend API client
5. `UserProvider` calls `usersApi.sync({ email, name, picture })`
6. API calls send `Authorization: Bearer <token>`
7. the API client redirects to `/auth/logout` on `401` responses so stale sessions are refreshed cleanly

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
