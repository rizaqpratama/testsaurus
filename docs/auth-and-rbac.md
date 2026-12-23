---
title: Authentication & Authorization (RBAC)
description: End-to-end reference for how Testsaurus authenticates users/automation and enforces role-based access control.
---

# Authentication & Authorization (RBAC)

This document is the single source of truth for how identity, authentication, and authorization work across
Testsaurus: the Next.js frontend, the NestJS backend, and the MCP server. It complements (and supersedes on
conflict) the shorter notes in `docs/backend/modules/users.md`, `docs/backend/modules/roles.md`, and
`docs/backend/modules/common-guards.md`.

There are **two authentication mechanisms** and one authorization model layered on top of each other:

1. **Authentication** — proving *who* is calling the API: Auth0 JWT for humans, API keys for automation
   (including CI ingest, §3.5). A handful of routes are also intentionally fully public (§3.4).
2. **Authorization (RBAC)** — deciding *what* an authenticated identity is allowed to do, via a
   super-admin bypass, project membership, and scope-based roles.

> ⚠️ **Read §3.4 and §6 before treating this doc as a complete security boundary reference.** A few routes
> bypass `AuthGuard`/`ProjectScopeGuard` entirely, and several real gaps remain in the authorization model.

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
        G --> H["ApiKeyGuard<br/>(global — runs on EVERY request,<br/>@SkipAuth() does not exempt it)"]
        H -->|X-API-Key header present but invalid/expired| REJECT["401"]
        H -->|X-API-Key present & valid| K["req.user set, apiKeyAuth=true"]
        H -->|no X-API-Key header| I["AuthGuard<br/>(global, Passport jwt)"]
        I -->|"@SkipAuth() on handler"| SA["AuthGuard exits early, allow.<br/>No @RequireScope on these routes either,<br/>so the handler runs unguarded —<br/>see §3.4"]
        I -->|apiKeyAuth already true from above| K
        I -->|neither: verifies RS256 sig via JWKS| J["UsersService.findByAuth0Sub"]
        J --> L[req.user]
        K --> SG{"@UseGuards(SuperAdminGuard)?"}
        L --> SG
        SA --> SAWARN["⚠️ effectively unguarded"]
        SG -->|yes| SAC{"req.user.isSuperAdmin?"}
        SAC -->|no| DENY[403]
        SAC -->|yes| ALLOW[Allow]
        SG -->|no, but @RequireScope present| M["ProjectScopeGuard"]
        M -->|apiKeyAuth=true| M1["Check key.scopes / key.projectIds only<br/>— isSuperAdmin and role lookups are NOT consulted"]
        M -->|JWT auth| M2{"isSuperAdmin?"}
        M2 -->|yes| ALLOW
        M2 -->|no| M3["union of the user's project-role scopes"]
        M1 --> ALLOW
        M3 --> ALLOW
        SG -->|no @UseGuards and no @RequireScope| ALLOW
    end
```

| Concern | Frontend | Backend | Automation (MCP / scripts) |
|---|---|---|---|
| Identity provider | Auth0 (`@auth0/nextjs-auth0`) | Auth0 (JWT verification only, no login flow) | Testsaurus API keys |
| Session storage | Auth0 encrypted session cookie | none (stateless, per-request JWT) | none (static header) |
| Credential sent to API | `Authorization: Bearer <Auth0 access token>` | — | `X-API-Key: tstsk_live_...` |
| Enforced by | `proxy.ts` middleware (redirect to login) | `AuthGuard` / `ApiKeyGuard` (global Nest guards) | `ApiKeyGuard` |
| Authorization model | `useHasScope()` UI gating (advisory only) | `ProjectScopeGuard` + `SuperAdminGuard` (authoritative) | `ProjectScopeGuard` (scopes embedded in the key) |

The frontend gate is convenience only — **the backend guards are the actual security boundary** for every route
that has one. That boundary still has real gaps today; see §3.4 and §6 before relying on this doc for a security
audit.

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

`proxy.ts` is registered under Next.js's **Proxy** convention (the middleware-equivalent entry point on
Next 16; `config.matcher` excludes static assets). On every request:

1. `auth0.middleware(request)` runs first — this handles the SDK's internal routes (`/auth/login`,
   `/auth/logout`, `/auth/callback`, session refresh) and always executes.
2. `/auth/*` paths pass through immediately (login/logout/callback must never be gated).
3. For everything else, `auth0.getSession(request)` is checked. No session → redirect to
   `/auth/login?returnTo=<original pathname>` (query string is **not** preserved — only `pathname` is copied,
   so a deep link with query params drops them across the login round trip).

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
2. Calls `POST /users/sync` with `{ name, picture }`. This is the **upsert-on-login** call — see
   §4.2. The client sends neither `sub` nor email: the backend reads both from the already-validated
   JWT and drops any such body field, so a client cannot write another user's record or claim their email.
3. On success, stores the returned `User` in Zustand (`setCurrentUser`, which also flips `userReady: true`).
4. On failure, still sets `userReady` (to `null` user) so the app doesn't hang.

`UserGate` wraps only the page `children` inside `ContentArea` and blocks rendering them until `userReady` is
true, preventing a flash of unauthenticated content while the sync round-trip is in flight. `Sidebar`, `TopBar`,
and `TabBar` render **outside** `UserGate` and manage their own `userReady`-gated data fetches internally
(e.g. `Sidebar.tsx`'s project list and scope effects).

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
- **Lookup**: keys are found by their first-16-character `keyPrefix` (`substring(0, 16)`, e.g. `tstsk_live_a1b2c`
  — 11-char literal prefix + 5 hex chars — used for display too), then the full key is bcrypt-compared against
  the stored hash. **This column has no database index or uniqueness constraint** (only `userId` is indexed by
  the creating migration) — every API-key-authenticated request currently does an unindexed scan of `api_keys`,
  and a prefix collision would silently resolve to whichever row `.getOne()` picks first.
- **Expiry**: optional `expiresAt`; expired keys are rejected at validation time.
- **Scoping**: each key carries its own `scopes: Scope[]` (defaults to `[WRITE_TEST_CASES, READ_TEST_RUNS]` if
  none are supplied) and an optional `projectIds: number[] | null` allowlist (`null` = all projects). This is
  declared as `@Column('simple-array', { nullable: true }) projectIds: number[] | null` with no transformer —
  TypeORM's `simple-array` type always hydrates as `string[]` (it splits the stored text on `,`, with no
  awareness of the declared TS type). `ProjectScopeGuard` compares this against a real `number`
  (`Number(params.projectId)`, §5.5), so `['1','2'].includes(1)` is `false`: **every key with a non-null
  `projectIds` allowlist is likely rejected on every project**, including ones it should be allowed on. This
  fails closed (403, not a security hole) but the allowlist feature as built looks broken; the only tests that
  touch this path construct the key in memory with real numbers, so a real DB round trip has not been exercised
  by the test suite. This means an API key's authority can be **narrower than the issuing user's** — see §5.5
  for how this is enforced (and §6 for where it is *not* enforced).
- **Self-service only**: `POST/GET /users/me/api-keys` and `DELETE /users/me/api-keys/:id` only manage the
  caller's own keys (`revoke()` scopes the delete to `{ id, userId }`). A user cannot list or revoke another
  user's keys via the API.
- **Privilege escalation guard has a default-scope gap**: `ApiKeyController.create()` only runs a check when
  the request body includes an explicit `scopes` array (`if (dto.scopes?.length && !req.user.isSuperAdmin)`) —
  it then rejects any requested scope the caller doesn't already hold, via
  `UsersService.getUserEffectiveScopes(userId)` (union of scopes across all the caller's project memberships).
  **If `scopes` is omitted, no check runs at all**, and the key silently receives the hardcoded default
  `[WRITE_TEST_CASES, READ_TEST_RUNS]` with `projectIds: null` (all projects) — so a user whose *only* role
  anywhere is `Tester` (which does not include `WRITE_TEST_CASES`) can still mint a default key with
  `WRITE_TEST_CASES` across every project in the installation, simply by not passing `scopes`. Super admins are
  exempt from the check regardless.
- **Usage tracking**: `lastUsedAt` is updated via an in-memory write-behind cache flushed to the DB every 30s
  (avoids a DB write on every authenticated request).

### 3.4 Public / unauthenticated endpoints

**`@SkipAuth()` only exempts a route from `AuthGuard`'s JWT check — it does NOT exempt it from `ApiKeyGuard`.**
`ApiKeyGuard` (`api-key.guard.ts`) has no `@SkipAuth()`/`Reflector` check at all and, as the first global
`APP_GUARD` (§3.1), runs unconditionally on **every** request, `@SkipAuth()` or not. Concretely: `GET /health`
with a malformed `X-API-Key` header returns `401 Invalid API key`, not a 200 — the route is only "public" for
requests that omit the header entirely.

Two routes use `@SkipAuth()` (an exhaustive grep of `backend/src` for the decorator):

| Route | File | Auth mechanism |
|---|---|---|
| `GET /health` | `backend/src/app.controller.ts` | None if no `X-API-Key` header is sent — intentionally public health check |

Two more routes are unauthenticated for a **different** reason — they're registered directly on the underlying
Express adapter / via `SwaggerModule.setup()` in `backend/src/main.ts`, so they never enter Nest's guard
pipeline at all (no `@SkipAuth()` involved, and a `@SkipAuth()` grep will never surface them):

| Route | File | Notes |
|---|---|---|
| `GET /api/docs` | `main.ts` (`SwaggerModule.setup('api/docs', app, document)`) | Swagger UI, mounted as raw middleware outside Nest guards |
| `GET /api/yaml` | `main.ts` (`app.getHttpAdapter().get('/api/yaml', ...)`) | Full OpenAPI spec as YAML, registered directly on the Express adapter, prefix-excluded |

Both disclose API surface (routes, DTOs, scope names) but not data — lower severity than the gaps below, but
still worth knowing about since this doc otherwise presents §3.4's `@SkipAuth()` table as the complete list of
unauthenticated routes.

### 3.5 CI ingest

`POST /runs/ingest` exists so GitHub CI systems can push results without an
Auth0 login. They are **ordinary scope-guarded routes** — no `@SkipAuth()`, no shared secret:

```ts
@Post('runs/ingest')
@RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRun')
```

A CI job authenticates with a normal Testsaurus API key (§3.3) sent as `X-API-Key: tstsk_live_...`, and
`ProjectScopeGuard` enforces the key's own `scopes` and `projectIds` allowlist exactly as it does everywhere
else. The key must hold `EXECUTE_TEST_RUNS` on the project owning the target run — the same scope as
`PATCH /runs/:runId/items/:itemId`, and one the `Tester` system role already includes, so a CI key needs no
authoring rights. Note that the **hardcoded default scopes** for a new key (`WRITE_TEST_CASES`,
`READ_TEST_RUNS`; §3.3) do *not* include it — an ingest key must be minted with explicit `scopes`.

**Project resolution.** These routes have no `:projectId` path param; the project is derived from the `runId`
the request is ingesting into. `ProjectScopeGuard.resolveProjectId()` has a last-priority fallback that reads
`req.body?.runId ?? req.query?.runId` and resolves it through `TestRun.projectId`. The query-string half is not
redundant: NestJS runs guards **before** interceptors, and multipart bodies are parsed by `FileInterceptor`
(multer), so `req.body` is still empty at guard time for file uploads. Only `json` and `urlencoded` body parsers
are registered globally (`main.ts`).

Practical consequence for callers:

| Ingest flavor | Request |
|---|---|
| JSON results | `POST /api/v1/runs/ingest` with `{ "runId": 42, "results": [...] }` — nothing extra needed |
| JUnit XML upload (multipart) | `POST /api/v1/runs/ingest?runId=42` — the query param is **required**, in addition to the `runId` form field the DTO still validates |

Without a resolvable `runId` the guard throws `403 Cannot resolve project` — it fails closed rather than
skipping enforcement.

> **History**: the route previously accepted a static ingest bearer secret. It now uses the same scoped API
> key authorization model as other automation endpoints; remove the retired secret from deployment config.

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
  picture: string;         // @Column({ nullable: true }) but the TS type isn't marked optional — can be undefined/absent
  isSuperAdmin: boolean;   // default false
  // integration credentials below are select:false (never loaded by default)
  jiraToken, confluenceToken, cucumberAccessToken, githubToken: string | null; // AES-256-GCM ciphertext, "v1:"-prefixed
  jiraBaseUrl, confluenceBaseUrl, confluenceEmail, cucumberClientId, cucumberUid: string | null;
  createdAt, updatedAt: Date;
  projectMembers: ProjectMember[];
}
```

Integration tokens (Jira/Confluence/Cucumber/GitHub) are **not part of RBAC** but live on the same
entity — they're per-user BYOK credentials for outbound integrations, encrypted at rest with AES-256-GCM by
`IntegrationCredentialsCryptoService` using a master key derived from `INTEGRATION_TOKENS_MASTER_KEY` (raw
32-byte base64, or scrypt-stretched otherwise). They are only ever loaded via explicit `resolve*Credentials()`
methods, never by a default `find`. `GET /users/me` exposes only `hasXToken: boolean` flags, never the secrets.

### 4.2 First-login upsert and auto-promotion (`syncUser`)

`POST /users/sync` → `SyncUserUseCase`:

- Looks up by `auth0Sub` (from the verified JWT, not client input).
- **New user**: needs a verified email claim (below), else `403`. Creates the row with that email and the
  name/picture from the request body. **The very first user ever
  created in the system is automatically promoted to super admin** (`isSuperAdmin = total === 0`). This is the
  only way to bootstrap a super admin — there is no seed script or env var for it.
- **Existing user**: refreshes `name`, and `email` only from a verified claim; `picture` is only overwritten when the
  request supplies a truthy value (`if (dto.picture) user.picture = dto.picture`) — keeps the profile in sync
  with the IdP without clearing the avatar if a sync call omits it. `isSuperAdmin` is left untouched.
- Invalidates the `user:sub:{auth0Sub}` cache entry.

Every subsequent login re-runs this sync, so name/email/avatar changes in Auth0 propagate automatically.

#### Required Auth0 Action

The email comes from two access-token claims that Auth0 does not add by itself. Create a **post-login**
Action in the Auth0 tenant and attach it to the Login flow **before deploying the backend**:

```js
exports.onExecutePostLogin = async (event, api) => {
  api.accessToken.setCustomClaim('https://testsaurus/email', event.user.email);
  api.accessToken.setCustomClaim('https://testsaurus/email_verified', event.user.email_verified);
};
```

Without a verified email claim, a new user is refused with `403` and an existing user keeps the stored
email. Tokens issued before the Action was attached lack the claims until the user signs in again.

### 4.3 Caching

| Cache key | TTL | Invalidated on |
|---|---|---|
| `user:sub:{auth0Sub}` | 5 min | `syncUser`, any settings update (Jira/Confluence/Cucumber/GitHub) |
| `user:roles:{userId}:{projectId}` | 10 min | `addProjectMember`, `updateMemberRoles`, `removeProjectMember` |
| `projects:gen` | 1 hr | membership add/remove (invalidates project-list caches elsewhere) |

Because `findByAuth0Sub` and `getUserProjectRoles` are on the hot path of **every** authenticated request, they
are cache-backed; membership *assignment* changes (`addProjectMember`/`updateMemberRoles`/`removeProjectMember`)
take effect immediately because those methods explicitly delete the relevant `user:roles:{userId}:{projectId}`
key. There are two exceptions where a write does **not** invalidate the cache that governs it:

> ⚠️ **Exception 1 — super-admin flag**: `UsersService.updateSuperAdmin()` (`PATCH /users/:id/super-admin`)
> saves the `isSuperAdmin` flag but **does not** invalidate `user:sub:{auth0Sub}`. Since `AuthGuard` resolves
> `req.user` from that cache on every JWT-authenticated request, **a demoted super admin retains full
> super-admin authority, and a newly promoted user does not receive it, for up to the remaining 5-minute cache
> TTL.**

> ⚠️ **Exception 2 — role *scope* edits**: `RolesService.update()` and `.remove()` (`roles.service.ts`) have no
> cache dependency at all — they mutate/delete the `Role` row but never touch
> `user:roles:{userId}:{projectId}`, which stores whole `Role[]` objects (scopes included) for 10 minutes and is
> exactly what `ProjectScopeGuard` reads. **Narrowing a custom role's scopes via `PATCH /roles/:id` leaves the
> old, broader scopes live for every member holding that role for up to 10 minutes** — the same class of bug as
> Exception 1, one layer down (role scopes instead of the super-admin flag).

### 4.4 Super admin

- `User.isSuperAdmin: boolean` — a single global flag, not a role or scope.
- Bypasses `ProjectScopeGuard` entirely (no project-membership or scope check at all — see §5.1).
- Required for all `SuperAdminGuard`-protected endpoints. This is a longer list than the RBAC-specific routes
  covered in §5: global user list, promoting/demoting other users (§4), role CRUD (§5.2), all
  project-membership management (§5.3), project create/update/delete, all global (non-project-scoped)
  `/schedules` routes, `/admin/prompts` (prompt templates), `/admin` LLM model cards, and a couple of one-off
  debug/reembed endpoints (`POST /test-runs/debug/backfill-snapshot-steps-list`,
  `POST /projects/:projectId/test-cases/reembed`).
- Granted via `PATCH /users/:id/super-admin` (itself super-admin-only) or via the initial-user bootstrap
  (§4.2). There is no self-service path to become a super admin.

---

## 5. Authorization (RBAC)

Testsaurus RBAC has three enforcement layers:

```
1. AuthGuard / ApiKeyGuard   →  who is this? (req.user) — global guards, always run first
2. SuperAdminGuard            →  is this a global admin? (route-level opt-in via @UseGuards)
3. ProjectScopeGuard           →  does req.user have the required scope on the resolved project? (route-level, via @RequireScope)
```

Layer 1 is guaranteed to run before 2 and 3 (global `APP_GUARD` providers always execute first). Layers 2 and 3
are both route-level guards applied via decorators; their relative order would follow decorator declaration
order rather than any framework guarantee, but no current handler combines both `SuperAdminGuard` and
`@RequireScope` on the same route, so this is a latent consideration rather than an active behavior.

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
implicit "write implies read." Each protected endpoint declares the scope(s) it needs, as an "any of" list when
more than one is passed (`ProjectScopeGuard` uses `meta.scopes.some(...)`, §5.5).

Not every scope in the enum is an independent gate in practice:

- **`AI_CHAT` and `READ/WRITE/DELETE_PRODUCT_KNOWLEDGE` are never required on their own.** Every AI-chat
  controller route declares `@RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES /* or WRITE */], ...)`
  (`ai-chat/ai-chat.controller.ts`), and every product-knowledge route pairs its `*_PRODUCT_KNOWLEDGE` scope
  with the matching `*_TEST_CASES` scope (`product-knowledge/product-knowledge.controller.ts`). Because these
  are "any of" lists, holding the paired `*_TEST_CASES` scope alone is always sufficient — `AI_CHAT` and the
  product-knowledge scopes can never by themselves deny or (independently) grant access to anything.
- **`DELETE_EMBEDDED_SCENARIOS` is dead code.** It exists in the enum and in the frontend scope list/UI, but no
  `@RequireScope` anywhere in `backend/src` references it — it is grantable (e.g. to an API key) but checked by
  nothing.
- `MANAGE_TEST_RUN_ARCHIVAL` and `RESTORE_PROJECT_BACKUPS`, by contrast, **are** properly wired as standalone
  gates (`archival/test-run-archival.controller.ts`, `project-backups/project-backups.controller.ts`).

### 5.2 Roles — named bundles of scopes

**Key files**: `backend/src/roles/{role.entity,roles.service,roles.controller}.ts`.

```ts
@Entity('roles')
class Role {
  id: number;
  name: string;             // unique
  description: string;      // @Column({ nullable: true }) but TS type isn't marked optional
  scopes: Scope[];           // simple-array, @Column({ nullable: true }) — guard code defensively does `role.scopes ?? []`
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

1. No `@RequireScope` metadata on the handler → pass through (guard is a no-op for unscoped routes). Metadata is
   read with `reflector.get(REQUIRED_SCOPE_KEY, context.getHandler())` — **handler-level only** (no
   `getAllAndOverride` walk up to the controller class), so a class-level `@RequireScope` is not supported;
   it must be applied per-method.
2. No `req.user` → `401`.
3. **Resolve the project ID** the request is acting on (`resolveProjectId`), in this priority order:
   1. `req.params.projectId` — used directly.
   2. `req.params.folderId` — looked up via the `Folder` repository to get its `projectId`.
   3. `req.params.key` with `entityType: 'TestRunArtifact'` — the storage-key path, §5.5.1.
   4. `req.params.id ?? req.params.testCaseId ?? req.params.itemId` — combined with the decorator's
      `entityType` to resolve indirectly (see the table below); if no `entityType` is given, the raw
      `:id` param is treated as a project ID directly.
   5. `req.body?.runId ?? req.query?.runId` (requires `entityType`) — the CI-ingest fallback, §3.5.
   6. None resolvable → `403 "Cannot resolve project"`.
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

#### 5.5.1 Storage-key project resolution (`GET /uploads/*key`)

`GET /uploads/*key` names its subject by S3 storage key, not by a numeric id, so none of the id-based paths
above can resolve it. With `entityType: 'TestRunArtifact'` the guard looks the key up by
`TestRunArtifact.storedName` and follows `testRunItem.testRun.projectId`. A wildcard key arrives as path
segments and is rejoined with `/` before the lookup, because `storedName` holds the whole path.

This doubles as the route's allowlist. The bucket it reads from also holds project backup archives, AI chat
context files and product-knowledge uploads; none of those have a `TestRunArtifact` row, so their keys resolve
to no project and the request is refused. Before this, the route was `@SkipAuth()` and would serve any of them
to anyone who guessed a key (issue #96).

Because the API is a separate origin and a browser cannot put a bearer token on an `<img src>` or an
`<a download>`, the frontend reaches this route through its own same-origin handler at
`/api/artifacts/[...key]`, which reads the Auth0 session cookie and adds the token server-side.

### 5.6 Effective-scopes endpoint

`GET /users/me/scopes` → `UsersService.getUserEffectiveScopes(userId)` returns the **union of scopes across
every project the user belongs to** (or `ALL_SCOPES` for a super admin). This is distinct from
`GET /projects/:id/members/me`, which returns scopes for **one specific project**. The former is used by
`ApiKeyController.create()` to cap the scopes a user can grant a new API key to (§3.3); it is not
project-scoped and shouldn't be used to gate a project-specific action.

---

## 6. Known Gaps and Drift (read before relying on this doc for security review)

Ranked roughly by severity:

- **API-key privilege escalation checks are incomplete in two ways** (§3.3):
  1. **Default-scope path**: the check in `ApiKeyController.create()` only runs when `scopes` is explicitly
     passed. Omitting it silently grants the hardcoded defaults (`WRITE_TEST_CASES`, `READ_TEST_RUNS`) across
     **all projects** (`projectIds: null`), even to a user whose only role anywhere (e.g. `Tester`) doesn't
     include `WRITE_TEST_CASES`.
  2. **Explicit-scope path is project-blind**: even when `scopes` is passed and validated, `dto.projectIds` is
     never checked against the caller's actual memberships. A user who is `Member` on project A but not a
     member of project B can request `{ scopes: ['WRITE_TEST_CASES'], projectIds: [B] }` — the check only
     verifies the caller holds `WRITE_TEST_CASES` *somewhere* (via `getUserEffectiveScopes`, a cross-project
     union), then happily mints a key that works on project B, where the caller has no standing at all.
  Both are real escalation paths, not just a documentation gap.
- **A project-scoped route has the scope guard attached but no scope declared, so it silently no-ops.**
  `GET /projects/:projectId/schedules` (`scheduler/scheduler.controller.ts`) carries
  `@UseGuards(AuthGuard, ProjectScopeGuard)` but no `@RequireScope`, unlike every sibling route in that
  controller (which all require `MANAGE_PROJECT_BACKUPS`). Since `ProjectScopeGuard` passes through when no
  `@RequireScope` metadata is present (§5.5 step 1), **any authenticated user — member of the project or
  not — can list any project's schedules**, and a project-restricted API key can reach it before its
  `projectIds` allowlist is ever consulted (that check only runs once metadata exists). Looks like an oversight
  given every sibling route is scoped.
- **Demoting/promoting a super admin, and narrowing a custom role's scopes, both have propagation delays** of up
  to 5 and 10 minutes respectively, because the writes don't invalidate the caches that gate authorization. See
  §4.3 (Exceptions 1 and 2).
- **`SuperAdminGuard`-only routes are not limited by an API key's own scopes.** Any endpoint gated purely by
  `SuperAdminGuard` (not `ProjectScopeGuard`) checks `req.user.isSuperAdmin` — so an API key issued by (i.e.
  belonging to) a super admin inherits full admin access on those routes regardless of the key's own `scopes`
  array. Scopes are only a hard boundary on `ProjectScopeGuard`-protected routes. (This applies to more routes
  than roles/users/membership alone — project CRUD, all global `/schedules` routes, `/admin/prompts`,
  `/admin` LLM model cards, and a couple of one-off debug/reembed endpoints are `SuperAdminGuard`-only too.)
- **`api_keys.keyPrefix` has no database index or uniqueness constraint** (§3.3) — every API-key request does an
  unindexed table scan, and a prefix collision resolves nondeterministically.
- **Two scopes in the enum are effectively decorative, one is fully dead** — see §5.1: `AI_CHAT` and the
  `*_PRODUCT_KNOWLEDGE` scopes are always OR'd with a `*_TEST_CASES` scope so they can never independently gate
  anything, and `DELETE_EMBEDDED_SCENARIOS` has no `@RequireScope` reference anywhere in the backend at all.
- **Scope enum drift**: `frontend/src/lib/scopes.ts` does not yet include `AI_CHAT`. Moot in practice today
  since `AI_CHAT` can't independently gate anything server-side either (see above), but worth fixing if that
  ever changes.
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
| `INTEGRATION_TOKENS_MASTER_KEY` | backend only | Encrypts per-user Jira/Confluence/Cucumber/GitHub tokens at rest (AES-256-GCM). **Not** related to RBAC scopes — this only protects outbound integration credentials. If unset and none of the four token columns has any non-null value across all users (encrypted or not), the backend boots with encryption disabled and warns; if unset and **any** token column has a non-null value, the backend refuses to boot. |
| `NEXT_PUBLIC_API_URL` | frontend | Backend base URL the API client targets |
| `BACKEND_API_KEY` / `BACKEND_TOKEN` (`BACKEND_URL` for the target host) | mcp-server | Automation credential (see §7) |

---

## 9. Quick Reference: Adding a New Protected Endpoint

1. Add/reuse a `Scope` in `backend/src/common/scopes.ts` (and mirror it in `frontend/src/lib/scopes.ts` if the
   UI needs to gate on it — see the drift note in §6).
2. Decorate the handler (per-method, not per-class — see §5.5 step 1): `@RequireScope(Scope.YOUR_SCOPE)` or
   `@RequireScope(Scope.YOUR_SCOPE, 'EntityType')` if the route's `:id` isn't itself a project ID.
3. If the entity is new to project resolution, add a case to `ProjectScopeGuard.resolveByEntityType()` and to
   the `EntityType` union in `require-scope.decorator.ts`.
4. For global-admin-only endpoints (not project-scoped), use `@UseGuards(SuperAdminGuard)` instead.
5. Consider whether an existing system role (`Member`, `Tester`) should include the new scope — system roles
   can only be edited by changing `RolesService.DEFAULTS` in code (not via the API, since system roles are
   immutable through the API), so a scope added there requires a code change + migration/backfill for existing
   seeded rows if you want existing installs to pick it up automatically.
6. **Do not reach for `@SkipAuth()` + a hand-rolled credential check.** `@SkipAuth()` exempts a route from
   `AuthGuard` only, and a route with no `@RequireScope` never runs `ProjectScopeGuard` at all — so a handler
   that authenticates itself is a handler with no scope enforcement. That combination is exactly what produced
   the CI-ingest hole since fixed in §3.5. If automation needs to call the route, give it an API key and
   `@RequireScope` like every other route; if the project isn't in the path, extend
   `ProjectScopeGuard.resolveProjectId()` (as §3.5's `runId` fallback does) rather than skipping the guard.
