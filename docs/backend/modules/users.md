# Users & Authorization Module

**Path**: `backend/src/users/`  
**Controller**: `UsersController`  
**Service**: `UsersService`  
**Entities**: `User`, `ProjectMember`

---

## Entity Schema

```ts
@Entity('users')
class User {
  id: number
  auth0Sub: string        // Auth0 subject ID, unique
  email: string
  name: string
  picture: string | null
  isSuperAdmin: boolean   // first user ever created is auto-promoted to SuperAdmin
  jiraToken: string | null       // select:false — only loaded explicitly
  jiraBaseUrl: string | null
  confluenceToken: string | null // select:false
  confluenceBaseUrl: string | null
  confluenceEmail: string | null
  projectMemberships: ProjectMember[]
  createdAt: Date
}

@Entity('project_members')
class ProjectMember {
  id: number
  projectId: number
  userId: number
  user: User
  roles: Role[]           // many-to-many via project_member_roles join table
  createdAt: Date
}
```

> `jiraToken`, `confluenceToken`, `bambooToken`, `cucumberAccessToken`, and `githubToken` are marked `select: false` — they are **never** included in normal queries. They are stored as AES-256-GCM ciphertext (v1:-prefixed) and loaded via credential resolver methods in `UsersService` (e.g. `resolveJiraCredentials()`, `resolveConfluenceCredentials()`).

---

## API Endpoints

| Method | Path | Guard | Description |
|---|---|---|---|
| `POST` | `/users/sync` | Auth | Upsert user from JWT claims (call on login) |
| `GET` | `/users/me` | Auth | Get current user's profile |
| `PATCH` | `/users/me/jira-settings` | Auth | Save personal Jira credentials |
| `PATCH` | `/users/me/confluence-settings` | Auth | Save personal Confluence credentials |
| `GET` | `/users` | SuperAdmin | List all users |
| `PATCH` | `/users/:id/super-admin` | SuperAdmin | Grant/revoke SuperAdmin |
| `GET` | `/projects/:projectId/members/me` | Auth | My roles in this project |
| `GET` | `/projects/:projectId/members` | SuperAdmin | List all members |
| `POST` | `/projects/:projectId/members` | SuperAdmin | Add a member |
| `PATCH` | `/projects/:projectId/members/:userId` | SuperAdmin | Update member roles |
| `DELETE` | `/projects/:projectId/members/:userId` | SuperAdmin | Remove a member |

---

## Service Logic

### `syncUser(dto): User`

Called on every login. Uses `auth0Sub` as the lookup key:
- **New user**: if `ALLOWED_SIGNUP_EMAIL_DOMAINS` is set, throws `ForbiddenException` when the email's domain isn't in the (comma-separated) allowlist. Otherwise creates with email/name/picture. The **first user ever** is automatically made SuperAdmin (`isSuperAdmin = total === 0`).
- **Existing user**: updates email, name, and picture — the domain check only runs for brand-new accounts, so existing users are never re-validated or locked out by allowlist changes.
- Clears the `user:sub:{auth0Sub}` cache after save.

This is app-level, defense-in-depth enforcement only — it runs after Auth0 has already created the identity. See [`auth0-restrict-signup-domain-action.md`](../auth0-restrict-signup-domain-action.md) for blocking disallowed domains at the Auth0 tenant itself.

### `findByAuth0Sub(sub): User | null`

Cached lookup by Auth0 subject, 5-minute TTL. Used by `AuthGuard` on every request.

### `addProjectMember(projectId, userId, roleIds): ProjectMember`

- Throws `ConflictException` if already a member.
- Assigns `Role` entities by ID.
- Clears `user:roles:{userId}:{projectId}` cache.
- Bumps `projects:gen` to invalidate the project list caches.

### `getUserProjectRoles(userId, projectId): Role[]`

Returns the user's roles for a project. Cached for 10 minutes. Used by `ProjectScopeGuard` on every scoped request.

### `getMe(userId)`: returns sanitized profile

Returns `hasJiraToken: boolean` and `jiraBaseUrl` instead of exposing the token directly.

---

## Roles & Scopes

**Roles** are reusable containers of **scopes** (`Scope[]`). A user can have multiple roles in a project, and the effective scope set is the **union** of all role scopes.

### Available Scopes (`common/scopes.ts`)

```
READ_TEST_CASES    WRITE_TEST_CASES    DELETE_TEST_CASES
READ_FOLDERS       WRITE_FOLDERS       DELETE_FOLDERS
READ_TEST_RUNS     WRITE_TEST_RUNS     DELETE_TEST_RUNS    EXECUTE_TEST_RUNS
READ_TAGS          WRITE_TAGS          DELETE_TAGS
READ_EMBEDDED_SCENARIOS  WRITE_EMBEDDED_SCENARIOS  DELETE_EMBEDDED_SCENARIOS
```

### Authorization Hierarchy

```
Request arrives with JWT
        │
        ▼
  AuthGuard — decodes JWT, loads User from DB
        │
   isSuperAdmin? ──yes──► all access granted
        │ no
        ▼
  ProjectScopeGuard — resolves projectId, checks scopes
        │
   has required scope? ──no──► 403 Forbidden
        │ yes
        ▼
   Handler proceeds
```

---

## Caching

```
user:sub:{auth0Sub}           — user lookup, 5 min TTL
user:roles:{userId}:{projectId} — role set for guard checks, 10 min TTL
```
