# Multitenancy for Testsaurus

*Revision 3: self-review, external review (`review.md`, same folder) and the user's answers. Changes are listed at the end.*

## Context
Testsaurus has no tenant concept: project `name`, `slug` and `tcPrefix` are unique across the whole app, roles and prompts are global, and resources are reached by sequential ids. The goal is a multitenant SaaS on **one PostgreSQL database**, with no data leaking between tenants, URLs of the form `localhost:3000/<tenant>/...`, and a UI to manage tenants.

**Decided by the user**
- Isolation: `tenantId` column + PostgreSQL row-level security (RLS). No partitioning now.
- One user can belong to many tenants.
- Platform super-admins create tenants and name the owner. No public signup.
- Per tenant: custom roles, LLM keys and models, AI prompt templates.

**Why no partitioning:** it forces `tenantId` into every primary key and unique constraint and adds nothing to isolation. Leading `tenantId` indexes and composite keys leave it possible later.

- Tenant owners/admins manage their own projects, members and roles (see Permissions).
- Each tenant has its own Jira site; integration tokens are stored per user *and* tenant (see Integrations).

**Proposed, confirmed by approving this plan**
1. The slug appears in **frontend** URLs. The API keeps its paths and takes an `X-Tenant: <slug>` header; API keys are bound to one tenant, so MCP and CI need no change.
2. Existing data moves into a `default` tenant; every existing user becomes a member. Existing super-admins stay platform admins.
3. Super-admins enter a tenant through its slug (audited); they never bypass RLS.

## Design

### Data model
- `tenants(id, slug unique, name, status active|suspended, createdAt)`
- `tenant_members(tenantId, userId, role owner|admin|member)`
- `tenant_invitations(tenantId, email, role, expiresAt, acceptedAt)`
- `tenantId int NOT NULL` on every tenant table. The column default changes over time:
  - when added: the `default` tenant's id, so the app keeps working before tenant context exists;
  - when RLS is enabled: `NULLIF(current_setting('app.tenant_id', true), '')::int`, so existing inserts fill it with no code change.
- **Tables without a TypeORM entity need it too:** `test_run_attempts`, `automation_build_exclusions`, `knowledge_chunks`, `test_case_embeddings`, `project_member_roles`, `test_case_tags`. There are 49 entities; take the list from the live schema, not from `DATABASE_ENTITIES`.
- **Control-plane tables, no RLS:** `tenants`, `tenant_members`, `tenant_invitations`, `users`, `api_keys` (gains `tenantId`). They are read before the tenant is known; queries filter in code and get explicit tests.
- **System roles are copied into each tenant**, so `roles.tenantId` is `NOT NULL` and member-role links can use composite keys. `SeedRolesService` becomes a per-tenant seeder, run at tenant creation. System roles are read-only to tenants.
- **Platform + tenant tables** (`tenantId` null = platform): `prompt_versions`/`prompt_blocks`, `llm_model_cards`, `schedules`/`schedule_executions`. Tenants read platform prompts and enabled model cards, but not platform schedules, and write only their own rows. Platform access needs a separate `app.platform_admin` setting. Sealed secrets on platform cards are never returned to tenants.
- `llm_platform_settings` is one row with `id = 1` today; add a separate `tenant_llm_settings(tenantId primary key, ...)` that falls back to it.
- Uniqueness becomes per tenant: project name/slug/`tcPrefix`, `test_cases.refId`, role name, ingest `idempotencyKey`.
- Composite foreign keys `(tenantId, parentId)`, because **FK checks ignore RLS**. Include `project_members(tenantId, userId) → tenant_members`, so a project member must belong to the tenant and removing a tenant member removes project access.
  - A tenant row **cannot** reference a platform row through a composite key. References to model cards (`selectedModelCardId`, `usedLlmModelCardId`, default card), and any to prompts, keep a plain foreign key plus a trigger that allows only the same tenant or platform.
  - Existing `ON DELETE SET NULL` keys must name the column, e.g. `SET NULL ("parentId")`; otherwise the delete also nulls `tenantId`.

### Enforcement
- **Two database roles.** An owner role runs migrations. The runtime role is not a superuser, owns nothing, and has `NOBYPASSRLS`. Compose's `POSTGRES_USER` is a superuser, so it must not be the runtime role. Startup fails if the runtime role owns a tenant table or can bypass RLS.
- `ENABLE ROW LEVEL SECURITY` with `USING` and `WITH CHECK`; no tenant set means no rows. **Do not `FORCE` it:** that also applies to the owner, so later data migrations and `SECURITY DEFINER` functions would silently see zero rows.
- **Migrations leave app boot.** `migrationsRun: true` in `database.config.ts` runs with the app's connection, and the runtime role cannot run DDL. Run them as a separate step with owner credentials (`DB_MIGRATION_*`), including Compose and E2E.
- **Tenant context:** `AsyncLocalStorage`. Middleware opens the store; a `TenantGuard` (`APP_GUARD` after `ApiKeyGuard` and `AuthGuard` in `identity.module.ts`) only fills it in. **Never `enterWith`**: the prototype lost context on every request. The guard checks membership and tenant status. API-key requests take the tenant from the key and reject a different header.
- **Routes without a tenant** are marked explicitly (`@TenantOptional()`): user sync, profile, my tenants, capabilities, health, `/admin/*`. Every other route rejects a missing tenant. Until step 6 a missing header may mean `default`, but only while exactly one tenant exists.
- **Connection binding:** set `app.tenant_id` on every connection checkout, overwriting any pooled value, beside the hook in `platform/database/typeorm-transaction-scopes.ts`. The external prototype shows this works with that hook, under these rules:
  - **Capture the tenant before asking the pool for a connection.** Reading it inside the pool callback gave the wrong tenant in 599 of 600 queries; capturing first gave 0 of 600.
  - `runInTenant` throws if called with a different tenant inside an open transaction; otherwise the old tenant silently stays.
  - No PgBouncer in transaction mode.
  - Cost: one extra round trip per checkout.
- `ProjectScopeGuard` stays as the project layer, but must confirm the project exists in the current tenant. Today it trusts `params.projectId`, and for super-admins it returns true without any lookup.

### Permissions
35 controllers use `SuperAdminGuard`. Split them:
- **Tenant owner/admin:** create/update/delete projects, project members, custom roles, tenant prompts, tenant model cards, build exclusions, re-embedding.
- **Platform only:** super-admin flag, platform schedules, system roles, platform prompts and cards, debug backfill.
- `GET /admin/users` returns every user in the database and feeds member selection. Tenants get a new endpoint listing only their own members.

### Integrations
- `JIRA_BASE_URL` is one server-wide site, so other tenants could not use their own Jira. It becomes a tenant setting, limited to `https://*.atlassian.net` unless a platform admin allows another host.
- User tokens live on the global `users` row. Once a tenant chooses the site, a shared token would be **sent to a host another tenant's admin controls**. Move tokens to `user_tenant_integrations(tenantId, userId, ...)`; existing ones migrate to `default`.
- Env fallback credentials (`system-integration-credentials.facade.ts`) apply only to `default`.

### Leak paths RLS does not cover
| Path | Fix |
|---|---|
| Cache (about 20 key patterns). `projects:user:<id>` would show tenant A's projects in tenant B; `cucumber:raw:<path>` is shared by **all users even today** | Wrap `CACHE_MANAGER` so keys are tenant-prefixed by default, with an explicit global option for `user:sub:*`. Cucumber keys also include the credential owner |
| Runtime DDL (`embedding.service.ts`, `product-knowledge.ts`, `initialize-catalog-search-index`) | Move into migrations. These catch errors and only log, so under the new role semantic search would **silently switch off** |
| LangGraph `PostgresSaver` (own pool, `setup()` in both chat graphs) | `setup()` always runs `CREATE SCHEMA`, so it fails for the runtime role even when the tables exist. Run it as the owner in the migration step, **skip it at runtime**, and fail loudly instead of falling back to `MemorySaver`. The tables have no `tenantId`, so they go on the exemption list. Check session ownership through RLS before using a `thread_id`. Keep existing ids: session ids are globally unique and changing them loses saved chats |
| Object storage | New keys under `tenants/<id>/`; old keys reachable only through RLS-protected rows |
| Artifact and report proxy routes (`frontend/src/app/api/`) | Pass the tenant on the URL; `<img>` cannot send headers |
| Backup restore, Cucumber import | Force the current `tenantId`; ignore ids from the file. Member restore matches users by email, so limit it to tenant members |

### Background work
Add `runInTenant(id, fn)` and `forEachTenant(fn)`; skip suspended tenants.
- The scheduler's boot load (`syncAll`) uses a narrow `SECURITY DEFINER` function; under RLS it would find no tenant schedules and they would stop after a restart. The runner sets context from `schedules.tenantId` on each run. Platform jobs loop over tenants.
- Report worker: claim and `recoverStale` go through narrow `SECURITY DEFINER` functions (fixed `search_path`) returning `(id, tenantId)`.
- Review every `OnModuleInit` that reads or writes tenant tables: with no context it sees nothing, and seeders may insert duplicates.

### Trusted email: fix now, as its own PR
`POST /users/sync` stores the email **sent by the client**, and `users.email` is not unique. Backup restore grants project access by matching emails (`restore-project-members.use-case.ts`), so someone who sets their email to a colleague's could receive that access **today**. Take the email only from a verified Auth0 token claim (needs an Auth0 Action adding `email` and `email_verified`, which the user must deploy first). Invitations rely on the same fix.

### Search performance
RLS stops Postgres using trigram indexes for `ILIKE`. The external test measured about 1 ms → 15 ms on 100,000 rows with a simple title search. Benchmark the app's real search before step 4 merges; if it is too slow, narrow by indexed `tenantId`/`projectId` first.

### Frontend
- Move `app/projects` and `app/settings` under `app/[tenant]/`. `/admin`, `/auth` and `/api` stay top level.
- `/` goes to the only tenant, or a picker. Old `/projects/...` links redirect to `/default/...`.
- One `useTenantPath()` helper for links and navigation (about 60 files), plus about 70 places that parse the path or params. `lib/api/client.ts` takes `X-Tenant` from the current URL, never the persisted store (two tabs could mix tenants), in all its fetch paths, streaming and uploads included.
- Persisted Zustand tabs and selections are namespaced by tenant; add a tenant switcher in the sidebar.
- Slugs: `^[a-z0-9][a-z0-9-]{1,38}$`, with reserved names (`admin`, `auth`, `api`, `docs`, `projects`, `settings`, `reference`, `github`, `uploads`, `health`, `_next`; `default` is taken by migration).
- Google Chat notification links include the slug.

### Tenant management UI
Follows `DESIGN.md` tokens.
- **`/admin/tenants`** (super-admin): list, create with owner email, rename, suspend/reactivate.
- **`/<tenant>/settings/organization`** (owner/admin): profile, members and invitations, integrations, custom roles, model cards, prompt overrides (tenant version wins, else platform).
- A tenant always keeps at least one owner. Tenant deletion is left out; suspend only.

## Delivery order (one PR each, app works after every step)
0. **Trusted email fix**, independent of the rest.
1. Separate migration step (including LangGraph `setup()`), two database roles, runtime DDL into migrations.
2. Tenant tables and `tenantId` columns defaulting to `default`; backfill.
3. Tenant context, guard, `@TenantOptional`, connection binding, background contexts, cache wrapper. Starts with the external prototype's cases as permanent tests, plus SSE streaming, which it did not cover.
4. RLS policies, context default, composite keys and triggers, per-tenant uniqueness, per-tenant system roles, ownership of prompts and model cards, integration credentials, remaining leak paths, search benchmark.
5. Permission split between platform and tenant admins.
6. Frontend `[tenant]` routing and switcher; then remove the `default` fallback.
7. Tenant management UI and invitations.
8. UI for custom roles, tenant LLM cards and prompt overrides.

Creating a second tenant stays disabled until step 6 is merged and the isolation suite passes.

Backend steps follow `docs/architecture/backend-architecture-conventions.md`: Identity owns tenants and membership, Platform owns context and database mechanics, `shared/` gets the tenant types.

## Verification
- **Isolation suite** (real Postgres, runtime role, two seeded tenants):
  - every table in the live schema either has RLS and a policy or is on a reviewed exemption list;
  - no context returns zero rows; cross-tenant insert, update and FK reference fail;
  - for every route taking an id, tenant A calling with tenant B's id gets 403/404, **repeated with a warm cache** and as a super-admin;
  - one user in two tenants sees different projects, scopes and tokens in each;
  - concurrent requests from two tenants on one- and three-connection pools never cross;
  - context survives uploads and SSE; switching tenant inside a transaction throws.
- Jobs: a scheduled job and a report generation for tenant B touch only tenant B; a restart creates no duplicate schedules.
- Startup: semantic search and the Postgres chat checkpointer are active under the runtime role.
- Performance: compare `EXPLAIN` for case search, dashboards and vector search before and after RLS.
- Migration: run on a copy of real data; row counts match and `tenantId` is null only on platform rows.
- Commands: `yarn typecheck`, `yarn test`, `yarn architecture:check`, `yarn test:architecture`, then `cd e2e && npm test` with updated URLs plus a two-tenant spec.
- Run `graphify update .` after code changes, if the tool is installed.

## Local setup note
The local `testsaurus` role owns its database, so it becomes the migration role; step 1 adds a runtime role.

## Changes
**Revision 3** (external review and user's answers)
- System roles copied per tenant; plain key plus trigger for model cards and prompts.
- Binding rules from the prototype; the spike is replaced by permanent tests.
- Trusted email fix pulled out as step 0.
- `schedules` back under RLS, with a definer function for the boot load.
- LangGraph `setup()` skipped at runtime; search benchmark added; prompt and card ownership moved to step 4.
- Not adopted: `BYPASSRLS` on the owner. Leaving out `FORCE` solves the same problem, and granting `BYPASSRLS` needs a superuser, which managed Postgres may not offer.

**Revision 2** (self-review)
- Removed `FORCE` RLS; migrations no longer run at app boot; temporary `tenantId` default.
- Added permission split, per-tenant integrations, tenantless routes, non-entity tables, project-member key, full cache fix.
- Second tenant waits for frontend routing.
