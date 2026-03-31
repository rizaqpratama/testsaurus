# State Management

**Library**: Zustand  
**Store path**: `frontend/src/store/index.ts`

---

## Store Shape

```ts
interface AppStore {
  // Navigation
  activeProjectId: number | null;
  setActiveProjectId: (id: number | null) => void;

  activeFolderId: number | null;
  setActiveFolderId: (id: number | null) => void;

  // Layout
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;

  // Modals
  activeModal: ModalName | null;
  modalPayload: unknown;
  openModal: (name: ModalName, payload?: unknown) => void;
  closeModal: () => void;

  // Cache busting
  projectsVersion: number;           // increment to trigger project list refresh
  bumpProjectsVersion: () => void;

  // Auth
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  userReady: boolean;
  setUserReady: (v: boolean) => void;

  // Scopes
  currentProjectScopes: Scope[];
  setCurrentProjectScopes: (scopes: Scope[]) => void;
}

type ModalName =
  | 'create-project'
  | 'edit-project'
  | 'create-folder'
  | 'edit-folder'
  | 'search'
  | 'move-item'
  | 'generate-from-jira';
```

---

## Key State

### `activeProjectId`

Set when the user navigates to a project. Used by almost every component to scope API calls.

### `currentProjectScopes`

Array of `Scope` strings loaded from `GET /projects/:projectId/members/me` when the active project changes. Read via `useHasScope(scope)` hook.

### `projectsVersion`

An integer that increments after project-mutating operations (create, update, delete) to signal the sidebar's project list to refetch.

### `activeModal` + `modalPayload`

Centralized modal state. `GlobalModals` component renders the correct modal based on `activeModal`. `modalPayload` carries data to pre-populate the modal (e.g. folder for "edit-folder" modal, TC for "generate-from-jira").

### `userReady`

Set to `true` only after `POST /users/sync` completes on first login. Components that depend on `currentUser` should check `userReady` before rendering to avoid flash of unauthenticated state.

---

# API Client

**Path**: `frontend/src/lib/api/`  
**Base client**: `client.ts`

---

## Base Client (`client.ts`)

A thin wrapper around `fetch` that:
- Reads `NEXT_PUBLIC_API_URL` for the base URL
- Attaches the JWT Bearer token from the auth context
- Unwraps `response.data` from the `TransformInterceptor` envelope
- Throws typed errors for non-2xx responses

---

## API Modules

| File | Resource | Key Functions |
|---|---|---|
| `projects.ts` | Projects | `list`, `get`, `create`, `update`, `delete`, `getStats` |
| `folders.ts` | Folders | `getTree`, `get`, `create`, `update`, `delete` |
| `test-cases.ts` | Test Cases | `list`, `get`, `create`, `update`, `delete`, `search`, `findSimilar`, `searchSemantic`, `addTag`, `removeTag`, `getMetadata`, `upsertMetadata` |
| `tags.ts` | Tags | `list`, `create`, `delete` |
| `test-runs.ts` | Test Runs | `list`, `get`, `create`, `update`, `delete`, `updateItem`, `uploadArtifact`, `deleteArtifact` |
| `users.ts` | Users | `syncUser`, `getMe`, `listUsers`, `getMemberRoles`, `getMyProjectRoles`, `addMember`, `updateMember`, `removeMember` |
| `roles.ts` | Roles | `list`, `get`, `create`, `update`, `delete` |
| `ai-generation.ts` | AI | `fetchJiraTicket`, `generateFromAC`, `generateFromJira` |
| `generation-profiles.ts` | Profiles | `list`, `get`, `create`, `update`, `delete` |
| `product-knowledge.ts` | Knowledge | `list`, `get`, `createText`, `createConfluence`, `uploadFile`, `update`, `delete`, `reindex` |
