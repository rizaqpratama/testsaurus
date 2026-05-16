# State Management

**Library**: Zustand  
**Store path**: `frontend/src/store/index.ts`

## Current Store Shape

```ts
interface AppState {
  activeProjectId: number | null;
  activeFolderId: number | null;
  sidebarCollapsed: boolean;
  activeModal:
    | 'create-project'
    | 'edit-project'
    | 'create-folder'
    | 'edit-folder'
    | 'create-test-suite'
    | 'edit-test-suite'
    | 'search'
    | 'move-item'
    | 'generate-from-jira'
    | null;
  modalPayload: unknown;
  projectsVersion: number;
  foldersVersion: number;
  testSuitesVersion: number;
  selectedTestSuiteIds: Record<number, number>;
  currentUser: CurrentUser | null;
  userReady: boolean;
  currentProjectScopes: string[];
  tabs: AppTab[];
  activeTabId: string | null;
  splitView: {
    open: boolean;
    testCaseId: number | null;
    width: number;
  };
}
```

## Current Responsibilities

The store currently manages:

- active project and folder selection
- sidebar collapse state
- global modal orchestration (including test-suite modals)
- project-list, folder-list, and test-suite-list refresh invalidation
- selected test suite per project
- current user and readiness state
- current project scopes
- open tabs
- split-view panel state

## Persistence

The store uses `persist(...)` and currently persists:

- `activeProjectId`
- `sidebarCollapsed`
- `selectedTestSuiteIds`
- `tabs`
- `activeTabId`

## User Sync

`userReady` is driven by `UserProvider`.

Current flow:

1. Auth0 session is available in layout
2. layout obtains an Auth0 access token for the configured API audience
3. `UserProvider` stores that token in the API client
4. `UserProvider` calls `usersApi.sync`
5. `setCurrentUser` stores the synced backend user and sets `userReady = true`
6. `UserGate` blocks rendering until that sync is complete

## Scope Handling

`currentProjectScopes` is an array of strings and is populated from the project-membership API. `useHasScope(scope)` uses that state and also checks `currentUser.isSuperAdmin`.

## API Client

The base client is `frontend/src/lib/api/client.ts`.

Current behavior:

- uses `NEXT_PUBLIC_API_URL` for the base URL
- stores the active Auth0 access token in memory
- sends `Authorization: Bearer <token>` on API requests
- returns the full response envelope rather than auto-unwrapping `data`
- redirects the browser to `/auth/logout` on `401` responses
- throws `ApiError` for non-2xx responses

This is the current implementation and should be documented as such.
