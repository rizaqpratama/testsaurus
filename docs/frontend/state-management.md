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
    | 'search'
    | 'move-item'
    | 'generate-from-jira'
    | null;
  modalPayload: unknown;
  projectsVersion: number;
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
- global modal orchestration
- project-list refresh invalidation
- current user and readiness state
- current project scopes
- open tabs
- split-view panel state

## Persistence

The store uses `persist(...)` and currently persists:

- `activeProjectId`
- `sidebarCollapsed`
- `tabs`
- `activeTabId`

## User Sync

`userReady` is driven by `UserProvider`.

Current flow:

1. Auth0 session is available in layout
2. `UserProvider` calls `usersApi.sync`
3. `setCurrentUser` stores the synced backend user and sets `userReady = true`
4. `UserGate` blocks rendering until that sync is complete

## Scope Handling

`currentProjectScopes` is an array of strings and is populated from the project-membership API. `useHasScope(scope)` uses that state and also checks `currentUser.isSuperAdmin`.

## API Client

The base client is `frontend/src/lib/api/client.ts`.

Current behavior:

- uses `NEXT_PUBLIC_API_URL` for the base URL
- stores the active user subject in memory
- sends `X-User-Sub` on API requests
- returns the full response envelope rather than auto-unwrapping `data`
- throws `ApiError` for non-2xx responses

This is the current implementation and should be documented as such.
