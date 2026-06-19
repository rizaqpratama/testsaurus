# Roles Module

**Path**: `backend/src/roles/`  
**Controller**: `RolesController`  
**Service**: `RolesService`  
**Entity**: `Role`

---

## Overview

Scope-based RBAC. Roles are collections of `Scope` enum values assigned to project members. Two system roles (`Member`, `Tester`) are auto-seeded on module init. System roles cannot be edited or deleted.

---

## Entity Schema

```ts
@Entity('roles')
class Role {
  id: number
  name: string              // unique
  description: string | null
  scopes: Scope[]           // simple-array
  isSystem: boolean         // default false
  createdAt: Date
  updatedAt: Date
}
```

---

## Scopes

```ts
enum Scope {
  READ_TEST_CASES, WRITE_TEST_CASES, DELETE_TEST_CASES,
  READ_FOLDERS, WRITE_FOLDERS, DELETE_FOLDERS,
  READ_TEST_RUNS, WRITE_TEST_RUNS, DELETE_TEST_RUNS, EXECUTE_TEST_RUNS,
  READ_TAGS, WRITE_TAGS, DELETE_TAGS,
  READ_EMBEDDED_SCENARIOS, WRITE_EMBEDDED_SCENARIOS, DELETE_EMBEDDED_SCENARIOS,
  MANAGE_PROJECT_BACKUPS, RESTORE_PROJECT_BACKUPS,
}
```

---

## API Endpoints

| Method | Path | Guard | Description |
|---|---|---|---|
| `GET` | `/roles` | SuperAdmin | List all roles |
| `POST` | `/roles` | SuperAdmin | Create custom role |
| `GET` | `/roles/:id` | SuperAdmin | Get role |
| `PATCH` | `/roles/:id` | SuperAdmin | Update custom role |
| `DELETE` | `/roles/:id` | SuperAdmin | Delete custom role |

---

## Service Logic

### `onModuleInit()`
- Seeds `Member` (all scopes) and `Tester` (read + execute scopes) if they do not exist. Both are marked `isSystem = true`.

### `create(dto)`
- Rejects duplicate role names with `ConflictException`.
- New roles are always `isSystem = false`.

### `update(id, dto)`
- Rejects editing system roles.
- Rejects name collisions.

### `remove(id)`
- Rejects deleting system roles.
- Catches FK violation `23503` and returns `ConflictException` if the role is assigned to any project members.

---

## Notable Business Rules

- **System roles are immutable** — only custom roles can be modified or deleted.
- **Role deletion is blocked by assignment** — a role linked to any project member cannot be removed.
- **Scopes are enforced by `ProjectScopeGuard`** and `@RequireScope()` decorator across the API.
