---
title: Authentication & Authorization (RBAC)
description: End-to-end reference for how Testsaurus authenticates users/automation and enforces role-based access control.
---

# Authentication & Authorization (RBAC)

This document is the single source of truth for how identity, authentication, and authorization work across
Testsaurus: the Next.js frontend, the NestJS backend, and the MCP server. It complements (and supersedes on
conflict) the shorter notes in `docs/backend/modules/users.md`, `docs/backend/modules/roles.md`, and
`docs/backend/modules/common-guards.md`.

There are **two independent identity systems** layered on top of each other:

1. **Authentication** — proving *who* is calling the API (Auth0 JWT for humans, API keys for automation).
2. **Authorization (RBAC)** — deciding *what* an authenticated identity is allowed to do, via a
   super-admin bypass, project membership, and scope-based roles.

---

## 1. Architecture at a Glance

```mermaid
flowchart TB
    subgraph Browser
        A[User] -->|login| B["Next.js proxy.ts<br/>(Auth0 middleware)"]
    end
    B -->|redirect if no session| C[Auth0 Universal Login]
    C -->|callback| B
    B -->|session cookie| D["app/layout.tsx<br/>(server component)"]
    D -->|getAccessToken audience=AUTH0_AUDIENCE| E[Auth0 Token Endpoint]
    D -->|renders| F["UserProvider (client)"]
    F -->|setAccessToken + POST /users/sync| G[Backend API]

    subgraph Backend[NestJS Backend]
        G --> H["ApiKeyGuard<br/>(global)"]
        H -->|X-API-Key present & valid| K[req.user set, skip JWT]
        H -->|no key| I["AuthGuard<br/>(global, Passport jwt)"]
        I -->|verifies RS256 sig via JWKS| J["UsersService.findByAuth0Sub"]
        J --> L[req.user]
        K --> M["ProjectScopeGuard<br/>(@RequireScope)"]
        L --> M
        M -->|isSuperAdmin| N[Allow]
        M -->|else: union of role scopes| N
    end
```

| Concern | Frontend | Backend | Automation (MCP / scripts) |
|---|---|---|---|
| Identity provider | Auth0 (`@auth0/nextjs-auth0`) | Auth0 (JWT verification only, no login flow) | Testsaurus API keys |
| Session storage | Auth0 encrypted session cookie | none (stateless, per-request JWT) | none (static header) |
| Credential sent to API | `Authorization: Bearer <Auth0 access token>` | — | `X-API-Key: tstsk_live_...` |
| Enforced by | `proxy.ts` middleware (redirect to login) | `AuthGuard` / `ApiKeyGuard` (global Nest guards) | `ApiKeyGuard` |
| Authorization model | `useHasScope()` UI gating (advisory only) | `ProjectScopeGuard` + `SuperAdminGuard` (authoritative) | `ProjectScopeGuard` (scopes embedded in the key) |

The frontend gate is convenience only — **the backend guards are the actual security boundary**. Every scope
check that matters is re-evaluated server-side on every request.

---

## 2. Frontend Authentication (Auth0 / Next.js)

**Key files**: `frontend/src/lib/auth0.ts`, `frontend/src/proxy.ts`, `frontend/src/app/layout.tsx`,
`frontend/src/components/providers/UserProvider.tsx`, `frontend/src/components/providers/UserGate.tsx`,
`frontend/src/lib/api/client.ts`.

### 2.1 Session bootstrap

`frontend/src/lib/auth0.ts` configures a single `Auth0Client` used everywhere:

```ts
export const auth0 = new Auth0Client({
  authorizationParameters: { audience: process.env.AUTH0_AUDIENCE },
});
```

The `audience` is what makes Auth0 issue an **API access token** (not just an ID token) scoped to the
Testsaurus backend.

### 2.2 Route protection (`proxy.ts`)

`proxy.ts` is registered as Next.js middleware (`config.matcher` excludes static assets). On every request:

1. `auth0.middleware(request)` runs first — this handles the SDK's internal routes (`/auth/login`,
   `/auth/logout`, `/auth/callback`, session refresh) and always executes.
2. `/auth/*` paths pass through immediately (login/logout/callback must never be gated).
3. For everything else, `auth0.getSession(request)` is checked. No session → redirect to
   `/auth/login?returnTo=<original path>`.

There is no per-route allowlist of "public" pages in the frontend today — **the entire app requires a session**
except the Auth0 SDK routes themselves.

### 2.3 Token acquisition and user sync (`layout.tsx` + `UserProvider`)

`app/layout.tsx` is a server component that runs on every navigation:

1. Reads the session: `const session = await auth0.getSession()`.
2. If a user is present, requests an access token: `auth0.getAccessToken({ audience: process.env.AUTH0_AUDIENCE })`.
3. If token acquisition fails (e.g. a stale session issued before the audience was configured, or a revoked
   grant), it **force-redirects to `/auth/logout`** rather than rendering a broken session.
4. Renders `<UserProvider accessToken email name picture>` (client component) alongside the app shell.

`UserProvider` (client-side):

1. Immediately calls `setAccessToken(accessToken)` on the API client module — an in-memory variable, not
   `localStorage`/cookies — so the token never touches persistent client storage.
2. Calls `POST /users/sync` with `{ email, name, picture }`. This is the **upsert-on-login** call — see
   §4.2. The Auth0 `sub` itself is *not* sent by the client; the backend reads it from the already-validated
   JWT (`req.jwtPayload.sub`), so a client cannot spoof another user's identity via this call.
3. On success, stores the returned `User` in Zustand (`setCurrentUser`, which also flips `userReady: true`).
4. On failure, still sets `userReady` (to `null` user) so the app doesn't hang.

`UserGate` blocks rendering of `children` until `userReady` is true, preventing a flash of unauthenticated UI
while the sync round-trip is in flight.

### 2.4 API client behavior

`frontend/src/lib/api/client.ts`:

- Holds the access token in a module-level variable (`_accessToken`), set once by `UserProvider`.
- Attaches `Authorization: Bearer <token>` to every request automatically.
- On any `401` response, hard-redirects the browser to `/auth/logout` — this is the client-side complement to
  the backend rejecting an expired/invalid JWT, and it's what recovers a session after token expiry.

### 2.5 UI-level scope gating (advisory, not authoritative)

`frontend/src/lib/scopes.ts` mirrors the backend `Scope` enum (see §6 for a drift note), and
`frontend/src/lib/useProjectScope.ts` exposes:

```ts
export function useHasScope(scope: Scope): boolean {
  const isSuperAdmin = useAppStore((s) => s.currentUser?.isSuperAdmin ?? false);
  const scopes = useAppStore((s) => s.currentProjectScopes);
  return isSuperAdmin || scopes.includes(scope);
}
```

`currentProjectScopes` is populated by `Sidebar.tsx` whenever the active project changes: it calls
`GET /projects/:projectId/members/me`, flattens the returned roles' scopes into a `Set`, and skips the fetch
entirely for super admins (who bypass all checks). Frontend code uses `useHasScope` to **hide** buttons/actions
a user can't perform — this only affects UX. The real enforcement is server-side (§5).

---

## 3. Backend Authentication

**Key files**: `backend/src/common/guards/{auth.guard,api-key.guard,jwt.strategy,jwks-key-provider,guards.module}.ts`.

### 3.1 Guard registration order

`GuardsModule` is `@Global()` and registers two `APP_GUARD` providers, which NestJS runs **in registration
order** for every request:

```ts
{ provide: APP_GUARD, useClass: ApiKeyGuard },   // runs first
{ provide: APP_GUARD, useClass: AuthGuard },      // runs second
```

1. **`ApiKeyGuard`** inspects `X-API-Key`.
   - No header → returns `true` immediately (pass-through; JWT auth will be tried next).
   - Header present → validates it via `ApiKeyService.validate()`. Invalid/expired key → `401`. Valid key →
     sets `req.user = key.user`, `req[API_KEY_AUTH_FLAG] = true`, `req[API_KEY_REQUEST_KEY] = key`, returns `true`.
2. **`AuthGuard`** (extends Passport's `AuthGuard('jwt')`):
   - `@SkipAuth()` on the handler/class → allow unconditionally.
   - If the API key guard already authenticated the request (`API_KEY_AUTH_FLAG === true`) → **skip JWT
     validation entirely** and allow.
   - Otherwise, runs the Passport `jwt` strategy, which verifies the bearer token's signature (RS256), audience,
     and issuer (`JwtStrategy` / `jwks-key-provider.ts`, §3.2). Missing/invalid token → `401`.
   - Stores the raw payload on `req.jwtPayload`.
   - Looks up the local user with `UsersService.findByAuth0Sub(payload.sub)` (cached, see §4.3).
   - If no local user exists and the handler is **not** annotated `@AllowNewUser()` → `401 "User not found — please sync first"`.
   - Otherwise sets `req.user` (possibly `null`, only allowed under `@AllowNewUser()` — used by `POST /users/sync`).

So an endpoint's effective auth mode is: **API key wins if present and valid**, otherwise JWT is required unless
`@SkipAuth()` is set.

### 3.2 JWT validation details (Auth0)

`JwtStrategy` configures Passport's `passport-jwt` with:

- `jwtFromRequest`: `Authorization: Bearer <token>` header.
- `audience`: `AUTH0_AUDIENCE` env var — rejects tokens minted for a different API.
- `issuer`: `https://${AUTH0_DOMAIN}/` — rejects tokens from a different Auth0 tenant.
- `algorithms`: `['RS256']` only — symmetric-key (`HS256`) tokens are rejected, preventing a classic
  algorithm-confusion attack.
- `secretOrKeyProvider`: `Auth0JwksKeyProvider` (`jwks-key-provider.ts`), which:
  1. Parses the unverified JWT header to read `kid` (key ID).
  2. Fetches `https://${AUTH0_DOMAIN}/.well-known/jwks.json` and caches the RSA keys (converted JWK → PEM) for
     **5 minutes**, keyed by `kid`.
  3. Rotates transparently — if Auth0 rotates signing keys, the next request with an unknown `kid` triggers a
     fresh fetch.

`JwtPayload.sub` is the durable link between Auth0 identity and the local `User` row (`user.auth0Sub`).

### 3.3 API keys (automation identity)

**Key files**: `backend/src/users/{api-key.entity,api-key.service,api-key.controller}.ts`.

API keys let scripts, CI jobs, and the MCP server authenticate without an Auth0 login flow.

- **Format**: `tstsk_live_<32 hex chars>` (16-byte random). Only the **bcrypt hash** (cost 12) is stored;
  the plaintext key is returned exactly once at creation time and is not retrievable afterward.
- **Lookup**: keys are found by their first-16-character `keyPrefix` (indexed, non-secret, used for display too —
  e.g. `tstsk_live_a1b2c3d4`), then the full key is bcrypt-compared against the stored hash.
- **Expiry**: optional `expiresAt`; expired keys are rejected at validation time.
- **Scoping**: each key carries its own `scopes: Scope[]` (defaults to `[WRITE_TEST_CASES, READ_TEST_RUNS]` if
  none are supplied) and an optional `projectIds: number[] | null` allowlist (`null` = all projects). This means
  an API key's authority can be **narrower than the issuing user's** — see §5.3 for how this is enforced.
- **Self-service only**: `POST/GET /users/me/api-keys` and `DELETE /users/me/api-keys/:id` only manage the
  caller's own keys (`revoke()` scopes the delete to `{ id, userId }`). A user cannot list or revoke another
  user's keys via the API.
- **Privilege escalation guard**: when creating a key with explicit `scopes`, `ApiKeyController.create()` checks
  those scopes against `UsersService.getUserEffectiveScopes(userId)` (the union of the caller's scopes across
  *all* their project memberships) and rejects any scope the caller doesn't already hold — **unless the caller
  is a super admin**, who can mint a key with any scope.
- **Usage tracking**: `lastUsedAt` is updated via an in-memory write-behind cache flushed to the DB every 30s
  (avoids a DB write on every authenticated request).

---

## 4. Users, Identity Linking, and Super Admin

**Key files**: `backend/src/users/{user.entity,users.service,users.controller}.ts`.

### 4.1 `User` entity

```ts
@Entity('users')
class User {
  id: number;
  auth0Sub: string;        // unique — the durable Auth0 identity link
  email: string;
  name: string;
  picture: string | null;
  isSuperAdmin: boolean;   // default false
  // integration credentials below are select:false (never loaded by default)
  jiraToken, confluenceToken, bambooToken, cucumberAccessToken, githubToken: string | null; // AES-256-GCM ciphertext, "v1:"-prefixed
  jiraBaseUrl, confluenceBaseUrl, confluenceEmail, cucumberClientId, cucumberUid: string | null;
  createdAt, updatedAt: Date;
  projectMembers: ProjectMember[];
}
```

Integration tokens (Jira/Confluence/Bamboo/Cucumber/GitHub) are **not part of RBAC** but live on the same
entity — they're per-user BYOK credentials for outbound integrations, encrypted at rest with AES-256-GCM by
`IntegrationCredentialsCryptoService` using a master key derived from `INTEGRATION_TOKENS_MASTER_KEY` (raw
32-byte base64, or scrypt-stretched otherwise). They are only ever loaded via explicit `resolve*Credentials()`
methods, never by a default `find`. `GET /users/me` exposes only `hasXToken: boolean` flags, never the secrets.

### 4.2 First-login upsert and auto-promotion (`syncUser`)

`POST /users/sync` → `UsersService.syncUser()`:

- Looks up by `auth0Sub` (from the verified JWT, not client input).
- **New user**: creates the row with email/name/picture from the request body. **The very first user ever
  created in the system is automatically promoted to super admin** (`isSuperAdmin = total === 0`). This is the
  only way to bootstrap a super admin — there is no seed script or env var for it.
- **Existing user**: refreshes email/name/picture (keeps profile in sync with the IdP) — `isSuperAdmin` is
  left untouched.
- Invalidates the `user:sub:{auth0Sub}` cache entry.

Every subsequent login re-runs this sync, so name/email/avatar changes in Auth0 propagate automatically.

### 4.3 Caching

| Cache key | TTL | Invalidated on |
|---|---|---|
| `user:sub:{auth0Sub}` | 5 min | `syncUser`, any settings update (Jira/Bamboo/Confluence/Cucumber/GitHub) |
| `user:roles:{userId}:{projectId}` | 10 min | `addProjectMember`, `updateMemberRoles`, `removeProjectMember` |
| `projects:gen` | 1 hr | membership add/remove (invalidates project-list caches elsewhere) |

Because `findByAuth0Sub` and `getUserProjectRoles` are on the hot path of **every** authenticated request, they
are cache-backed; role/membership changes take effect within the cache TTL (immediately for the acting user's
next request, since the relevant key is explicitly deleted).

### 4.4 Super admin

- `User.isSuperAdmin: boolean` — a single global flag, not a role or scope.
- Bypasses `ProjectScopeGuard` entirely (no project-membership or scope check at all — see §5.1).
- Required for all `SuperAdminGuard`-protected endpoints (§5.2): global user list, promoting/demoting other
  users, role CRUD, and all project-membership management (add/list/update/remove members).
- Granted via `PATCH /users/:id/super-admin` (itself super-admin-only) or via the initial-user bootstrap
  (§4.2). There is no self-service path to become a super admin.

---

## 5. Authorization (RBAC)

Testsaurus RBAC has three enforcement layers, evaluated per-request in this order:

```
1. AuthGuard / ApiKeyGuard   →  who is this? (req.user)
2. SuperAdminGuard            →  is this a global admin? (route-level opt-in)
3. ProjectScopeGuard           →  does req.user have the required scope on the resolved project?
```

### 5.1 Scopes — the atomic permission unit

**Canonical source**: `backend/src/common/scopes.ts`.

```ts
enum Scope {
  READ_TEST_CASES, WRITE_TEST_CASES, DELETE_TEST_CASES,
  READ_FOLDERS, WRITE_FOLDERS, DELETE_FOLDERS,
  READ_TEST_RUNS, WRITE_TEST_RUNS, DELETE_TEST_RUNS, EXECUTE_TEST_RUNS,
  READ_TAGS, WRITE_TAGS, DELETE_TAGS,
  READ_EMBEDDED_SCENARIOS, WRITE_EMBEDDED_SCENARIOS, DELETE_EMBEDDED_SCENARIOS,
  MANAGE_PROJECT_BACKUPS, RESTORE_PROJECT_BACKUPS,
  MANAGE_TEST_RUN_ARCHIVAL,
  READ_PRODUCT_KNOWLEDGE, WRITE_PRODUCT_KNOWLEDGE, DELETE_PRODUCT_KNOWLEDGE,
  AI_CHAT,
}
```

Scopes are plain string enum values (persisted as `simple-array` columns), never hierarchical — there's no
implicit "write implies read." Each protected endpoint declares the scope(s) it needs.

### 5.2 Roles — named bundles of scopes

**Key files**: `backend/src/roles/{role.entity,roles.service,roles.controller}.ts`.

```ts
@Entity('roles')
class Role {
  id: number;
  name: string;             // unique
  description: string | null;
  scopes: Scope[];           // simple-array
  isSystem: boolean;         // seeded roles only
  createdAt, updatedAt: Date;
}
```

Two **system roles** are auto-seeded on module init (idempotent — only created if missing by name) and cannot
be edited or deleted:

| Role | Scopes | Intent |
|---|---|---|
| `Member` | `ALL_SCOPES` (every scope in the enum) | Full read/write/delete/execute access to project content |
| `Tester` | `READ_TEST_CASES`, `READ_FOLDERS`, `READ_TEST_RUNS`, `EXECUTE_TEST_RUNS`, `READ_TAGS`, `READ_EMBEDDED_SCENARIOS` | View everything, execute test runs, cannot author content |

Custom roles can be created with any subset of scopes via `RolesController` (all endpoints
`SuperAdminGuard`-protected, and `@ApiExcludeController()` — not in the public Swagger/OpenAPI surface):

| Method | Path | Notes |
|---|---|---|
| `GET` | `/roles` | List all roles |
| `POST` | `/roles` | Create a custom role (always `isSystem = false`); `409` on duplicate name |
| `GET` | `/roles/:id` | Get one role |
| `PATCH` | `/roles/:id` | Update; `400` if `isSystem`, `409` on name collision |
| `DELETE` | `/roles/:id` | Delete; `400` if `isSystem`; `409` if the role is still assigned to any `project_member_roles` row (FK violation `23503` caught and translated) |

### 5.3 Project membership — where roles attach to users

**Key file**: `backend/src/users/project-member.entity.ts`.

```ts
@Entity('project_members')
@Unique(['projectId', 'userId'])
class ProjectMember {
  id: number;
  projectId: number;
  userId: number;
  roles: Role[];   // many-to-many via project_member_roles join table, eager-loaded
  createdAt: Date;
}
```

- A `(project, user)` pair is unique — a user is either a member of a project or not; there's no "pending
  invite" state.
- A member can hold **multiple roles simultaneously**; effective permissions are the **union** of every
  assigned role's scopes (`RolesService`/`ProjectScopeGuard` both do `roles.flatMap(r => r.scopes)`).
- Membership management is entirely super-admin gated:

| Method | Path | Guard | Notes |
|---|---|---|---|
| `GET` | `/projects/:projectId/members/me` | Auth only | Any authenticated user can see **their own** roles in a project |
| `GET` | `/projects/:projectId/members` | SuperAdmin | List every member |
| `POST` | `/projects/:projectId/members` | SuperAdmin | Add `{ userId, roleIds }`; `409` if already a member |
| `PATCH` | `/projects/:projectId/members/:userId` | SuperAdmin | Replace the member's role set |
| `DELETE` | `/projects/:projectId/members/:userId` | SuperAdmin | Remove membership |

There is no project-scoped "project owner" or "project admin" concept in the data model — project-level
membership is only editable by *global* super admins. Regular members cannot invite or manage other members of
their own project, even with the `Member` role.

### 5.4 `SuperAdminGuard`

The simplest guard — no scope logic, just:

```ts
canActivate(context) {
  const user = context.switchToHttp().getRequest().user;
  if (!user) throw new UnauthorizedException();
  if (!user.isSuperAdmin) throw new ForbiddenException('Super admin access required');
  return true;
}
```

Applied with `@UseGuards(SuperAdminGuard)` at the controller level (`RolesController`) or per-route
(`UsersController`'s admin endpoints, project-membership management). It runs **after** `AuthGuard`/`ApiKeyGuard`
have already populated `req.user`, so an API key's `user` is also subject to this check (a key belonging to a
super admin passes; note this means the effective admin scope of an API key is *not* limited by the key's own
`scopes` array for these routes — anything gated purely by `SuperAdminGuard` checks `req.user.isSuperAdmin`, not
the key's scope list).

### 5.5 `ProjectScopeGuard` — the core enforcement point

**Key files**: `backend/src/common/decorators/require-scope.decorator.ts`,
`backend/src/common/guards/project-scope.guard.ts`.

Declared per-handler with a decorator that also wires up the guard:

```ts
@RequireScope(Scope.WRITE_TEST_CASES)
@RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_FOLDERS])   // "any of"
@RequireScope(Scope.DELETE_TEST_CASES, 'TestCase')             // with entity-type resolution
```

```ts
export const RequireScope = (scopes: Scope | Scope[], entityType: EntityType | null = null) =>
  applyDecorators(
    SetMetadata(REQUIRED_SCOPE_KEY, { scopes: Array.isArray(scopes) ? scopes : [scopes], entityType }),
    UseGuards(ProjectScopeGuard),
  );
```

`ProjectScopeGuard.canActivate()` runs this sequence:

1. No `@RequireScope` metadata on the handler → pass through (guard is a no-op for unscoped routes).
2. No `req.user` → `401`.
3. **Resolve the project ID** the request is acting on (`resolveProjectId`), in this priority order:
   1. `req.params.projectId` — used directly.
   2. `req.params.folderId` — looked up via the `Folder` repository to get its `projectId`.
   3. `req.params.id ?? req.params.testCaseId ?? req.params.itemId` — combined with the decorator's
      `entityType` to resolve indirectly (see the table below); if no `entityType` is given, the raw
      `:id` param is treated as a project ID directly.
   4. None resolvable → `403 "Cannot resolve project"`.
4. **If the request was authenticated via API key** (`req[API_KEY_AUTH_FLAG]`):
   - If the key has a non-null `projectIds` allowlist and the resolved project isn't in it → `403`.
   - If none of the key's own `scopes` intersect the required scopes → `403`.
   - *(The key's user identity and project role assignments are irrelevant here — an API key's authority is
     exactly what's embedded on the key itself.)*
5. **Otherwise (JWT auth)**:
   - `user.isSuperAdmin` → allow unconditionally, no membership lookup at all.
   - Load the user's roles for the resolved project (`getUserProjectRoles`, cached). Empty → `403 "Not a member
     of this project"`.
   - Union all role scopes into a `Set`; if none of the required scopes are in that set → `403`.

#### Entity-type project resolution

When a route's primary key isn't itself a project ID (e.g. `DELETE /test-cases/:id`), the decorator passes an
`entityType` and the guard looks up the owning project via that entity's own `projectId` (or a relation chain
for nested entities):

| `entityType` | Resolution |
|---|---|
| `TestCase` | `TestCase.projectId` |
| `TestRun` | `TestRun.projectId` |
| `TestRunItem` | `TestRunItem.testRun.projectId` |
| `TestRunArtifact` | `TestRunArtifact.testRunItem.testRun.projectId` |
| `Tag` | `Tag.projectId` |
| `GenerationProfile` | `GenerationProfile.projectId` |
| `KnowledgeDocument` | `KnowledgeDocument.projectId` |
| `AiChatSession` | `AiChatSession.projectId` |
| `AiChatMessage` | `AiChatMessage.session.projectId` |

### 5.6 Effective-scopes endpoint

`GET /users/me/scopes` → `UsersService.getUserEffectiveScopes(userId)` returns the **union of scopes across
every project the user belongs to** (or `ALL_SCOPES` for a super admin). This is distinct from
`GET /projects/:id/members/me`, which returns scopes for **one specific project**. The former is used by
`ApiKeyController.create()` to cap the scopes a user can grant a new API key to (§3.3); it is not
project-scoped and shouldn't be used to gate a project-specific action.

---

## 6. Known Drift / Things to Watch

- **Scope enum drift**: `frontend/src/lib/scopes.ts` does not yet include `AI_CHAT`, which exists in
  `backend/src/common/scopes.ts`. UI gates using `useHasScope(Scope.AI_CHAT)` cannot currently be written on the
  frontend without adding it there first; the backend enforces it regardless via `@RequireScope` on AI-chat
  endpoints.
- **API-key scope escalation is closed for scope grants, not for admin routes**: `ApiKeyController.create()`
  prevents a non-super-admin from minting a key with scopes they don't personally hold, but any endpoint gated
  only by `SuperAdminGuard` (not `ProjectScopeGuard`) checks `req.user.isSuperAdmin` — so an API key issued by a
  super admin inherits full admin access on those routes regardless of the key's own `scopes` array. Scope
  keys are only a hard boundary on `ProjectScopeGuard`-protected routes.
- **No project-level admin role**: only global super admins can manage project membership; there's no
  delegated "project owner" capability today.
- **Auto-promotion is one-shot and unrecoverable via API**: if the first user is ever demoted and no other
  super admin exists, there is no self-service path back to super admin — it requires direct DB access.

---

## 7. MCP Server Authentication

**Key files**: `mcp-server/src/index.ts`, `mcp-server/src/client.ts`.

The MCP server is a separate automation client that talks to the backend purely over the API-key path (no
Auth0 involved):

- Reads `BACKEND_API_KEY` (preferred) or `BACKEND_TOKEN` from the environment; refuses to start with neither.
- `BACKEND_API_KEY` is sent as `X-API-Key` — same validation path as §3.3, so its effective permissions are
  exactly the scopes and `projectIds` baked into that key when it was created.
- `BACKEND_TOKEN` (if used instead) would be sent as a bearer JWT — subject to the same `AuthGuard`/JWKS
  validation as a frontend session token.

---

## 8. Environment Configuration Reference

| Variable | Used by | Purpose |
|---|---|---|
| `AUTH0_DOMAIN` | frontend + backend | Auth0 tenant domain; backend derives JWKS URL and issuer from it |
| `AUTH0_AUDIENCE` | frontend + backend | API identifier; frontend requests tokens for it, backend validates tokens were issued for it |
| `AUTH0_CLIENT_ID` / `AUTH0_CLIENT_SECRET` / `AUTH0_SECRET` | frontend only | `@auth0/nextjs-auth0` SDK config (login flow, session cookie encryption) |
| `INTEGRATION_TOKENS_MASTER_KEY` | backend only | Encrypts per-user Jira/Confluence/Bamboo/Cucumber/GitHub tokens at rest (AES-256-GCM). **Not** related to RBAC scopes — this only protects outbound integration credentials. If unset and no tokens exist yet, the backend boots with encryption disabled and warns; if unset and plaintext tokens already exist, the backend refuses to boot. |
| `NEXT_PUBLIC_API_URL` | frontend | Backend base URL the API client targets |
| `BACKEND_API_KEY` / `BACKEND_TOKEN` | mcp-server | Automation credential (see §7) |

---

## 9. Quick Reference: Adding a New Protected Endpoint

1. Add/reuse a `Scope` in `backend/src/common/scopes.ts` (and mirror it in `frontend/src/lib/scopes.ts` if the
   UI needs to gate on it — see the drift note in §6).
2. Decorate the handler: `@RequireScope(Scope.YOUR_SCOPE)` or `@RequireScope(Scope.YOUR_SCOPE, 'EntityType')` if
   the route's `:id` isn't itself a project ID.
3. If the entity is new to project resolution, add a case to `ProjectScopeGuard.resolveByEntityType()` and to
   the `EntityType` union in `require-scope.decorator.ts`.
4. For global-admin-only endpoints (not project-scoped), use `@UseGuards(SuperAdminGuard)` instead.
5. Consider whether an existing system role (`Member`, `Tester`) should include the new scope — system roles
   can only be edited by changing `RolesService.DEFAULTS` in code (not via the API, since system roles are
   immutable through the API), so a scope added there requires a code change + migration/backfill for existing
   seeded rows if you want existing installs to pick it up automatically.
