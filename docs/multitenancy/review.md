# Review: Multitenancy for Testsaurus

- **Date:** 2026-12-23
- **Plan reviewed:** `plan.md` (same folder), revision 2
- **Repo state:** `master` at `64ddad71`

## Verdict

The architecture is sound: RLS with a tenant-bound connection works against the repo's real transaction hook. Do not start building from the plan as written. Six parts fail or are missing, and step 2 breaks the app.

Each finding is marked **Tested** (reproduced in a prototype) or **Code** (from reading the source).

## Must fix in the plan

### 1. Platform rows conflict with composite foreign keys (Tested)
A tenant row cannot reference a platform role whose `tenantId` is null; the insert fails the foreign key. This breaks `project_member_roles` for the built-in Member and Tester roles, and any other tenant row pointing at a platform row.

**Fix:** copy system roles into each tenant, or use a plain foreign key plus a trigger check.

### 2. `FORCE` RLS also blocks the owner role (Tested)
With an owner that is not a superuser and lacks `BYPASSRLS`:
- a later backfill migration updated 0 rows, with no error;
- the `SECURITY DEFINER` claim function saw 0 rows. With `BYPASSRLS` it saw all 100,000.

Compose hides this because its owner is a superuser.

**Fix:** give the owner role `BYPASSRLS` and never use it at runtime.

### 3. Chat history would silently stop persisting (Tested + Code)
LangGraph's `PostgresSaver.setup()` always runs `CREATE SCHEMA IF NOT EXISTS`. The runtime role is refused, even when the tables already exist. `chat-graph.service.ts` catches the error and falls back to `MemorySaver`.

**Fix:** run `setup()` as the owner at deploy time, skip it at runtime, and fail loudly instead of falling back.

### 4. Migrations run at boot with the app's credentials (Code)
`database.config.ts` sets `migrationsRun: true`, using the same login as the app.

**Fix:** step 1 needs a separate migration connection and deploy step.

### 5. Tenant owners would have almost no power (Code)
Creating, editing and deleting projects, and managing members and roles, all require `SuperAdminGuard`. About 35 controllers use it.

**Fix:** add a tenant-admin guard, and list which super-admin routes move to it.

### 6. Scheduled jobs would stop after a restart (Code)
`SchedulerService.syncAll()` loads schedules at boot with no tenant set. Under RLS, tenant schedules return nothing and never register.

**Fix:** load them through a cross-tenant function, and have the runner set the tenant explicitly on each run.

## Answers to the five open questions

### 1. Header or path for the API
Keep the `X-Tenant` header. API keys carry their own tenant, so MCP and CI do not change. Add:
- Reject requests with a missing header; never default to a tenant.
- Take the frontend tenant from the current URL, not the persisted store, so two tabs cannot mix.
- Cover `/uploads/*` and the two frontend proxy routes (`api/artifacts`, `api/report-attachments`).

### 2. Connection binding
It works, with one serious trap.

| Test | Result |
|---|---|
| Tenant read inside the pool's callback, 1 connection | 599 of 600 got the wrong tenant |
| Tenant read inside the pool's callback, 3 connections | 551 of 600 got the wrong tenant |
| Tenant captured before requesting a connection | 0 of 600 wrong, both pool sizes |
| No tenant set, on a connection last used by a tenant | 0 rows (fails closed) |
| Transaction, transaction participant, use after rollback | Correct tenant |
| Cross-tenant insert | Rejected by policy |
| Nest upload and JSON body, guard updates a store opened by middleware | 300 of 300 correct each |
| Nest upload and JSON body, guard calls `enterWith` | Context lost on all 300 each |
| Switching tenant inside an open transaction participant | Silently keeps the old tenant |

Rules to add to the plan:
- Capture the tenant **before** asking the pool for a connection.
- Open the `AsyncLocalStorage` store in middleware; the guard only mutates it. Never use `enterWith`.
- `runInTenant` must throw if called with a different tenant inside an open transaction.
- Do not use PgBouncer in transaction mode with session settings.

Cost: about 0.05 ms per checkout locally (0.089 ms against 0.038 ms), or one extra network round trip in production.

### 3. Leak paths outside RLS
The plan's table is incomplete. Add (all from code):

| Path | Problem |
|---|---|
| `projects:user:<id>` cache | A user in two tenants would see the first tenant's project list in the second |
| `cucumber:raw:<path>` and action-word caches | Keys ignore whose credentials fetched the data, so they can already leak between users today |
| Integration tokens on `users` | Jira, Confluence, GitHub and Cucumber tokens follow a person into every tenant; decide whether that is intended |
| `JIRA_BASE_URL` | Server-wide, so other tenants cannot use their own Jira even with personal tokens |
| `llm_platform_settings` | A single row with id 1; it needs a new key to hold per-tenant settings |
| Tables without their own entity | `project_member_roles`, `test_case_tags`, `knowledge_chunks`, `test_case_embeddings`, `test_run_attempts`, `automation_build_exclusions` |
| LangGraph checkpoint tables | No `tenantId`; the "every table has RLS" test needs an explicit exemption list |

The plan's own cache example, `similar:<id>`, is only ever deleted, never read.

**Search performance (Tested):** RLS stops Postgres using trigram indexes for `ILIKE`, because the operator is not leakproof. A simple title search went from about 1 ms to 15 ms on 100,000 rows. The app's real search query is more complex and was not measured, so benchmark it before step 4.

### 4. Delivery order
Step 2 fails as written (Tested): adding the `NOT NULL` column with the context default errors on existing rows. The steps do not need merging:
- **Step 2:** add the column with `DEFAULT 1` (the `default` tenant's id). Existing and new rows fill correctly.
- **Step 4:** switch to the context default when RLS turns on.
- **Step 4 also takes** the role, prompt and model-card ownership decisions from step 7, since the policies depend on them.
- **Second tenant:** keep it disabled until step 6, not step 4. Routing and tenant admin do not exist before then.

### 5. Invitation security
Confirmed from code, and it matters today:
- `sync-user.use-case.ts` saves whatever email the client sends.
- `users.email` is not unique.
- Restoring a project backup matches members by email, so someone who sets their email to a colleague's could receive that person's project access.

**Fix now, as its own PR:** use a verified email claim from the Auth0 token.

## Suggested next steps
1. Fix the email trust issue, independent of multitenancy.
2. Decide how system roles work (copy per tenant, or plain foreign key plus trigger).
3. Decide whether integration tokens belong to the user or to the user within a tenant.
4. Update the plan with the six fixes, the binding rules and the revised delivery order.

## How this was tested, and limits
- Throwaway local Postgres 18, `typeorm` 0.3.31, `pg` 8.23.0, `@langchain/langgraph-checkpoint-postgres` 1.0.5, and an unmodified copy of `typeorm-transaction-scopes.ts`.
- Ran on Node 26; the project targets Node 24+.
- The prototype used small stand-in tables and controllers, not the full app.
- Not done: the repo's test suite, a line-by-line audit of every raw query, and a test of the email issue against a running app.
