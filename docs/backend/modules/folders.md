# Folders Module

**Path**: `backend/src/folders/`  
**Controller**: `FoldersController`  
**Service**: `FoldersService`  
**Entity**: `Folder`

---

## Entity Schema

```ts
@Entity('folders')
class Folder {
  id: number           // PK, auto-increment
  name: string
  description: string  // nullable markdown text
  background: string   // nullable Gherkin "Background:" block (shared preconditions)
  projectId: number
  project: Project
  parentId: number     // nullable — null for root folders
  parent: Folder       // self-referential ManyToOne
  children: Folder[]   // self-referential OneToMany
  testCases: TestCase[]
  position: number     // integer for ordering, default 0
  createdAt: Date
  updatedAt: Date
}
```

### Background Field

The `background` column stores a Gherkin `Background:` block (without the `Background:` header line). At runtime, the frontend walks the ancestor chain and displays inherited backgrounds above the scenario in `TestCaseDetail` and `TestRunDetail`. This allows shared preconditions (e.g. "Given I am logged in as an admin") to be defined once at a high folder level.

---

## API Endpoints

| Method | Path | Scope Required | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/folders` | `READ_FOLDERS` | Full nested tree for the project |
| `POST` | `/projects/:projectId/folders` | `WRITE_FOLDERS` | Create a folder |
| `PATCH` | `/projects/:projectId/folders/:id` | `WRITE_FOLDERS` | Update folder |
| `DELETE` | `/projects/:projectId/folders/:id` | `DELETE_FOLDERS` | Delete folder (cascades to children and TCs) |

---

## Service Logic

### `findTree(projectId): FolderNode[]`

Returns the full folder hierarchy for a project as a nested tree.

1. Loads all folders for the project flat, ordered by `position ASC, name ASC`.
2. Builds a tree in-memory using a `Map<id, FolderNode>`.
3. Iterates nodes: if a `parentId` exists and the parent is in the map, appends to `parent.children`; otherwise treats as root.
4. Caches the result under `tree:{projectId}` for 10 minutes.

```ts
interface FolderNode {
  id: number;
  name: string;
  description?: string;
  background?: string;
  projectId: number;
  parentId: number | null;
  position: number;
  children: FolderNode[];
  createdAt: Date;
  updatedAt: Date;
}
```

### `create(projectId, dto): Folder`
- Sets `position` to `dto.position ?? 0`.
- Invalidates `tree:{projectId}` cache.
- Emits an audit log `created` event via `AuditLogService`.

### `update(projectId, id, dto): Folder`
- Computes a `before`/`after` snapshot and calls `computeDiff`.
- Only logs an audit event if at least one field actually changed.
- Invalidates `tree:{projectId}` cache.

### `remove(projectId, id): void`
- TypeORM `CASCADE` on `parentId` deletes all child folders recursively.
- TypeORM `CASCADE` on `folderId` in `TestCase` deletes all contained test cases.
- Invalidates `tree:{projectId}` cache.
- Emits an audit log `deleted` event.

---

## Cascade Behavior

| Action | Effect |
|---|---|
| Delete folder | All child folders deleted (recursive cascade) |
| Delete folder | All test cases in that folder deleted |
| Delete project | All folders deleted (projectId FK CASCADE) |
