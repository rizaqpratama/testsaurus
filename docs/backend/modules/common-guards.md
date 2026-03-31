# Common: Guards & Scopes

**Path**: `backend/src/common/`  
**Files**: `guards/auth.guard.ts`, `guards/project-scope.guard.ts`, `guards/super-admin.guard.ts`, `scopes.ts`, `decorators/require-scope.decorator.ts`

---

## AuthGuard

Applied **globally** via `GuardsModule`. Every request must carry a valid JWT Bearer token.

**Flow**:
1. Reads `Authorization: Bearer <token>` header.
2. Decodes and verifies the JWT (Auth0-issued).
3. Calls `UsersService.findByAuth0Sub(sub)` to load the `User` entity.
4. Sets `req.user = user`.
5. Throws `401 Unauthorized` if no token or the user is not found in the database.

> To access `req.user` in a controller, inject it via `@Req() req: { user: User }`.

---

## SuperAdminGuard

A simple guard that throws `403 Forbidden` if `req.user.isSuperAdmin !== true`. Applied with `@UseGuards(SuperAdminGuard)` on specific endpoints.

Used for: create/update/delete projects, manage global roles, manage all project members, grant/revoke SuperAdmin.

---

## ProjectScopeGuard

Applied via `@RequireScope(scope, entityType?)`. Verifies the authenticated user has a specific scope within the resolved project.

### Scope Resolution

The guard resolves `projectId` from route params using this precedence:

```
1. params.projectId          — direct project route
2. params.folderId           → DB lookup Folder.projectId
3. params.id  (no entityType) → treated as projectId itself
4. params.id, params.testCaseId, params.itemId  (with entityType) → DB lookup
```

When `entityType` is provided, the guard performs a DB query to resolve the owning project:

| entityType | Lookup |
|---|---|
| `TestCase` | `test_cases.projectId` |
| `TestRun` | `test_runs.projectId` |
| `TestRunItem` | `test_run_items → test_runs.projectId` |
| `TestRunArtifact` | `test_run_artifacts → test_run_items → test_runs.projectId` |
| `Tag` | `tags.projectId` |
| `GenerationProfile` | `generation_profiles.projectId` |
| `KnowledgeDocument` | `knowledge_documents.projectId` |
| `AiChatSession` | `ai_chat_sessions.projectId` |

### Authorization Flow

```
1. No @RequireScope metadata → pass-through (public or just AuthGuard-protected)
2. User is SuperAdmin → pass (bypass all scope checks)
3. Resolve projectId from route params
4. Load user's roles for the project (cached)
5. Compute effective scopes = union of all role.scopes
6. Check if required scope is in the set → 403 if missing
```

---

## `@RequireScope` Decorator

```ts
@RequireScope(Scope.WRITE_TEST_CASES)
// or, for entity-level routes:
@RequireScope(Scope.DELETE_TEST_RUNS, 'TestRun')
```

Stores the `{ scope, entityType }` metadata on the handler using NestJS Reflector. `ProjectScopeGuard` reads this metadata to determine what to check.

---

## Scope Enum (`scopes.ts`)

```ts
enum Scope {
  READ_TEST_CASES           = 'READ_TEST_CASES',
  WRITE_TEST_CASES          = 'WRITE_TEST_CASES',
  DELETE_TEST_CASES         = 'DELETE_TEST_CASES',

  READ_FOLDERS              = 'READ_FOLDERS',
  WRITE_FOLDERS             = 'WRITE_FOLDERS',
  DELETE_FOLDERS            = 'DELETE_FOLDERS',

  READ_TEST_RUNS            = 'READ_TEST_RUNS',
  WRITE_TEST_RUNS           = 'WRITE_TEST_RUNS',
  DELETE_TEST_RUNS          = 'DELETE_TEST_RUNS',
  EXECUTE_TEST_RUNS         = 'EXECUTE_TEST_RUNS',

  READ_TAGS                 = 'READ_TAGS',
  WRITE_TAGS                = 'WRITE_TAGS',
  DELETE_TAGS               = 'DELETE_TAGS',

  READ_EMBEDDED_SCENARIOS   = 'READ_EMBEDDED_SCENARIOS',
  WRITE_EMBEDDED_SCENARIOS  = 'WRITE_EMBEDDED_SCENARIOS',
  DELETE_EMBEDDED_SCENARIOS = 'DELETE_EMBEDDED_SCENARIOS',
}

export const ALL_SCOPES = Object.values(Scope);
```

`ALL_SCOPES` is used when creating a super-role that grants every permission (e.g. a default "Admin" role in a project).

---

## Adding a New Scope-Guarded Endpoint

If the endpoint's `:id` param refers to a non-project entity:

1. Add a new `case` to `ProjectScopeGuard.resolveByEntityType()`.
2. Add the entity type to `ScopeMeta['entityType']` union in `require-scope.decorator.ts`.
3. Decorate the handler: `@RequireScope(Scope.WRITE_X, 'YourEntity')`.
