# Multitenancy execution tracker

Read [plan.md](plan.md) for the design and [review.md](review.md) for the tested findings behind it.
Update this file in the same PR as each step.

**Last updated:** 2026-12-23
**Next up:** step 1

## Steps

| Step | Scope | Status |
|---|---|---|
| 0 | Trusted email fix | In review, branch `fix/trusted-user-email` |
| 1 | Separate migration step (incl. LangGraph `setup()`), two database roles, runtime DDL into migrations | Not started |
| 2 | Tenant tables, `tenantId` columns defaulting to `default`, backfill | Not started |
| 3 | Tenant context, guard, connection binding, background contexts, cache wrapper | Not started |
| 4 | RLS policies, composite keys, per-tenant uniqueness and roles, integration credentials, leak paths | Not started |
| 5 | Permission split between platform and tenant admins | Not started |
| 6 | Frontend `[tenant]` routing and switcher | Not started |
| 7 | Tenant management UI and invitations | Not started |
| 8 | UI for custom roles, tenant LLM cards, prompt overrides | Not started |

Do not allow a second tenant until step 6 is merged and the isolation suite passes.

## Step 0 notes

- The email and user id now come only from the verified Auth0 token.
- Passed on 2026-12-23: backend tests, frontend tests, `architecture:check`, `test:architecture`,
  and typecheck for backend, frontend and shared.
- Not run: the e2e suite, and a sign-in against a real Auth0 tenant.
- `mcp-server` typecheck fails (out of memory on Node 26.14; with a larger heap, `TS2589`).
  Step 0 does not change that package; it was not compared against a clean `master`.

**Before deploying:** attach the post-login Action in
[auth-and-rbac.md](../auth-and-rbac.md) ("Required Auth0 Action"), or new users get `403`.

**After deploying:** emails stored earlier were client-supplied. Each is corrected at that user's next
sign-in; until then, backup restore still matches members on the stored value.

## Continue on another machine

```bash
git fetch origin && git switch fix/trusted-user-email   # or dev, once merged
corepack enable        # or: npm i -g corepack; the repo pins Yarn 4.10.3, so do not use npm install
yarn install
yarn workspace @testsaurus/shared build
cp backend/.env.example backend/.env                    # then fill in the Auth0 values
```

PostgreSQL 18 with pgvector (macOS):

```bash
brew install postgresql@18 pgvector && brew services start postgresql@18
export PATH="/opt/homebrew/opt/postgresql@18/bin:$PATH"
psql -d postgres -c "CREATE ROLE testsaurus LOGIN PASSWORD 'testsaurus';" -c "CREATE DATABASE testsaurus OWNER testsaurus;"
psql -d testsaurus -c "CREATE EXTENSION vector;" -c "CREATE EXTENSION pg_trgm;"
```

Step 1 turns this role into the migration owner and adds a separate runtime role.

## Open items

- Cucumber Studio response caching is not keyed by the credential owner. Planned in step 4; it does not
  depend on multitenancy and can be fixed earlier.
- Benchmark the real search query under RLS before step 4 merges.
