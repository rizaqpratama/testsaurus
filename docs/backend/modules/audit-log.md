# Audit Log Module

**Path**: `backend/src/audit-log/`

## Entity

Current `AuditLog` fields:

- `id`
- `entityType`
- `entityId`
- `projectId`
- `action`
- `actorId`
- `actorSub`
- `diff`
- `createdAt`

`actor` is a nullable relation to `User`.

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/projects/:projectId/audit-logs` | paginated audit log list |
| `GET` | `/projects/:projectId/audit-logs/actors` | actor lookup for one entity |

The actor lookup endpoint currently expects query params:

- `entityType`
- `entityId`

## Current Service Behavior

### `log(...)`

- persists one audit record
- stores both `actorId` and `actorSub`
- swallows failures intentionally
- clears cached actor info for the entity
