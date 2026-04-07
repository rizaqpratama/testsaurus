# Common: Guards & Scopes

**Path**: `backend/src/common/`

## AuthGuard

`AuthGuard` is applied globally through the guards module.

### Current behavior

The current implementation does **not** verify bearer tokens.

It currently:

1. checks for `@SkipAuth()`
2. reads `req.headers['x-user-sub']`
3. calls `UsersService.findByAuth0Sub(sub)`
4. stores the resolved user on `req.user`
5. throws `401` if the header is missing or the user is not found

This guard should be documented exactly as implemented today.

## SuperAdmin behavior

Super admins are handled as a bypass inside `ProjectScopeGuard` by checking `user.isSuperAdmin`.

## ProjectScopeGuard

`ProjectScopeGuard` enforces `@RequireScope(scope, entityType?)`.

### Resolution order

Current project resolution order is:

1. `params.projectId`
2. `params.folderId` via folder lookup
3. `params.id ?? params.testCaseId ?? params.itemId` plus `entityType` lookup
4. `params.id` as direct project ID when no `entityType` is provided

### Current supported `entityType` values

- `TestCase`
- `TestRun`
- `TestRunItem`
- `TestRunArtifact`
- `Tag`
- `GenerationProfile`
- `KnowledgeDocument`
- `AiChatSession`
- `AiChatMessage`

### Scope evaluation

Current flow:

1. no metadata means pass-through
2. missing `req.user` means unauthorized
3. `isSuperAdmin` means allow
4. resolve `projectId`
5. load project roles for the user
6. union all role scopes
7. require the declared scope
