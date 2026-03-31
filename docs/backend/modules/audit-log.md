# Audit Log Module

**Path**: `backend/src/audit-log/`  
**Controller**: `AuditLogController`  
**Service**: `AuditLogService`  
**Entity**: `AuditLog`

---

## Entity Schema

```ts
@Entity('audit_logs')
class AuditLog {
  id: number
  entityType: 'TestCase' | 'Folder' | 'TestRun' | 'TestRunItem'   // AuditEntityType
  entityId: number
  projectId: number
  action: 'created' | 'updated' | 'deleted'                        // AuditAction
  actorId: number | null   // FK to users.id (nullable for system actions)
  actorSub: string | null  // Auth0 sub (belt-and-suspenders if user is deleted later)
  actor: User              // relation
  diff: Record<string, any>  // JSON blob with before/after/changes
  createdAt: Date
}
```

### `diff` Structure

```jsonc
// created
{ "after": { "title": "...", "status": "draft", ... } }

// updated
{
  "before": { "title": "old title", "status": "draft" },
  "after":  { "title": "new title", "status": "active" },
  "changes": {
    "title":  { "old": "old title", "new": "new title" },
    "status": { "old": "draft",     "new": "active" }
  }
}

// deleted
{ "before": { "title": "...", "status": "active", ... } }
```

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/audit-logs` | `READ_TEST_CASES` | Paginated audit log for a project |
| `GET` | `/audit-logs/:entityType/:entityId/actors` | Auth | Created/updated-by info for an entity |

---

## Service Logic

### `log(entityType, entityId, projectId, action, actor, diff): void`

Called by services after each mutation. **Failures are silently swallowed** — audit logging must never interrupt the main request flow.

- Persists an `AuditLog` row.
- Clears the `audit:actors:{entityType}:{entityId}` cache.

### `computeDiff(before, after): changes`

Helper exported from the service. Compares two plain objects using JSON stringification:

```ts
export function computeDiff(before, after): Record<string, { old: any; new: any }>
```

Returns only the keys where `JSON.stringify(before[key]) !== JSON.stringify(after[key])`.

Called by `TestCasesService`, `FoldersService`, `TestRunsService`, and `TestRunsService.updateItem` before calling `auditLog.log()`.

### `getEntityActors(entityType, entityId): { createdBy, updatedBy }`

Returns who created and last updated an entity, formatted as `{ name, email, at }`. Cached for 5 minutes.

Used in `TestCaseDetail`, `FolderDetail` etc. to show "Created by X at Y, Last updated by Z at W."

### `findByProject(projectId, options): PaginatedResult`

Returns paginated audit logs for a project, with optional filtering by `entityType` and `entityId`. Ordered `DESC` by `createdAt`. Cached for 2 minutes.

---

## Which Services Emit Audit Events

| Service | Events |
|---|---|
| `TestCasesService` | `TestCase` created, updated, deleted |
| `FoldersService` | `Folder` created, updated, deleted |
| `TestRunsService` | `TestRun` created, updated, deleted; `TestRunItem` updated |

> `AuditLogService` is injected as `@Optional()` in each service — the module still works if audit log is not imported (no circular dependency risk).
