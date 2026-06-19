# E2E Testcontainers Release Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a release-gating end-to-end test harness for Testsaurus using `Playwright` plus `Testcontainers` `ComposeEnvironment`, running against an ephemeral full-stack stack with real frontend, real backend, real Postgres, and deterministic fake external services.

**Architecture:** The E2E harness owns environment lifecycle and data readiness. `Testcontainers` starts a dedicated E2E compose topology, setup runs migrations and seed, Playwright drives real browser flows against the frontend URL, and only true external services are substituted with fakes. Auth uses a narrow E2E mode that still exercises real backend user resolution and authorization.

**Tech Stack:** Next.js 16 App Router, NestJS 11, PostgreSQL, npm workspaces, Turbo, Playwright, Testcontainers for Node, Docker Compose.

---

## File Structure Map

- `package.json`
Responsibility: Add root scripts for E2E setup and execution if the harness is managed from the repo root.

- `docker-compose.yml`
Responsibility: Reference point for existing service images and env wiring that the dedicated E2E compose file should mirror selectively.

- `compose.e2e.yml` (new)
Responsibility: Define the E2E-only stack for `postgres`, `backend`, `frontend`, and fake external services with health checks and test-oriented env wiring.

- `e2e/package.json` (new) or `package.json` + `e2e/` directory
Responsibility: Define the E2E workspace/runtime dependencies and scripts.

- `e2e/playwright.config.ts` (new)
Responsibility: Configure Playwright, artifacts, CI workers, and lifecycle hooks.

- `e2e/src/global-setup.ts` (new)
Responsibility: Start the `ComposeEnvironment`, wait for readiness, run migrations/seed, and export resolved service URLs to the test run.

- `e2e/src/global-teardown.ts` (new)
Responsibility: Tear down the environment and preserve diagnostics.

- `e2e/src/fixtures/*.ts` (new)
Responsibility: Provide shared test fixtures, auth bootstrapping helpers, and fake-service controls.

- `e2e/src/specs/*.spec.ts` (new)
Responsibility: Hold the initial 5-8 release-critical Playwright journeys.

- `backend/src/app.controller.ts`
Responsibility: Existing public `/health` route; may need readiness expansion if DB-backed health is required for E2E startup guarantees.

- `backend/src/main.ts`
Responsibility: Existing app bootstrap and global prefix exclusions; likely needs E2E env plumbing only if new public setup or readiness endpoints are introduced.

- `backend/src/common/guards/auth.guard.ts`
Responsibility: Current JWT-to-user resolution; likely extension point for narrow E2E auth support without bypassing real authorization.

- `backend/src/common/guards/jwt.strategy.ts`
Responsibility: Current Auth0 JWT validation; likely extension point for an E2E token path or alternate strategy when E2E mode is enabled.

- `backend/src/users/*`
Responsibility: User lookup and sync flow used by authenticated frontend sessions; likely reused by E2E session bootstrap.

- `frontend/src/app/layout.tsx`
Responsibility: Current Auth0 session lookup and access-token injection into `UserProvider`; likely needs an E2E-only path because browser E2E cannot depend on a live Auth0 session.

- `frontend/src/lib/auth0.ts`
Responsibility: Current Auth0 client creation; may need E2E gating or parallel session bootstrap logic.

- `frontend/src/components/providers/UserProvider.tsx`
Responsibility: Sets the bearer token and syncs the current user; likely reused after E2E session bootstrap resolves a token.

- `backend/Dockerfile`
Responsibility: Existing production-like backend image build; likely reused or minimally adapted for the E2E stack.

- `frontend/Dockerfile`
Responsibility: Existing production-like frontend image build; likely reused or minimally adapted for the E2E stack.

- `backend/src/database/**/*`
Responsibility: Existing DB module, migrations, and data-source utilities; likely source of migration/seed execution hooks for E2E setup.

- `docs/superpowers/specs/2026-06-03-e2e-testcontainers-release-gate-design.md`
Responsibility: Approved design reference for this plan.

### Task 1: Scaffold the E2E Harness and Dedicated Stack

**Files:**
- Create: `compose.e2e.yml`
- Create: `e2e/package.json` or root-level `e2e/` harness files
- Create: `e2e/playwright.config.ts`
- Modify: `package.json`

- [ ] **Step 1: Add the E2E package/harness entrypoint**

Create a dedicated E2E area with dependencies for:

- `@playwright/test`
- `testcontainers`
- any small utility dependencies required for env and process control

Decision:

- Prefer a dedicated `e2e/` workspace if that fits the repo’s workspace conventions cleanly.
- Fall back to a root-level `e2e/` directory plus root scripts if adding another workspace is unnecessarily invasive.

- [ ] **Step 2: Create `compose.e2e.yml`**

Define:

- `postgres`
- `backend`
- `frontend`
- fake external services required by day-one gated flows

Requirements:

- health checks on all core services
- E2E-only env vars
- no dependency on the existing external `minio_minionetwork`
- ports and service names that work under Testcontainers-managed compose execution

- [ ] **Step 3: Add Playwright config with lifecycle hooks**

Configure:

- `globalSetup`
- `globalTeardown`
- CI reporter/artifact settings
- conservative worker defaults
- `baseURL` consumption from setup-generated env

- [ ] **Step 4: Add root scripts**

Add scripts for:

- E2E install/bootstrap
- local E2E run
- CI E2E run

Expected result:

- one stable command can run the full E2E gate locally and in CI

### Task 2: Add Backend E2E Auth and Readiness Support

**Files:**
- Modify: `backend/src/common/guards/auth.guard.ts`
- Modify: `backend/src/common/guards/jwt.strategy.ts`
- Modify: `backend/src/app.controller.ts`
- Modify: `backend/src/main.ts`
- Create/Modify: narrow E2E-only auth helpers under `backend/src/common` or `backend/src/auth` if needed

- [ ] **Step 1: Add a narrow E2E auth mode**

Support an E2E-only authentication path that can mint or accept deterministic test credentials for seeded users while preserving:

- request authentication
- user lookup
- membership lookup
- authorization checks

The implementation should not become a blanket auth bypass.

- [ ] **Step 2: Add or expand readiness behavior**

The existing `/health` endpoint currently returns a static `{ status: 'ok' }`.

Upgrade or add a readiness path that confirms:

- app boot completed
- database connectivity is live

This readiness endpoint should remain suitable for container health checks.

- [ ] **Step 3: Add E2E-only setup surface if needed**

If the auth model or fake-service control needs a backend endpoint for:

- test login bootstrap
- fake-provider mode switching
- seed-aware user selection

keep it:

- E2E-only
- clearly gated by env
- excluded from normal production behavior

### Task 3: Add Frontend E2E Session Bootstrap

**Files:**
- Modify: `frontend/src/app/layout.tsx`
- Modify: `frontend/src/lib/auth0.ts`
- Modify: `frontend/src/components/providers/UserProvider.tsx`
- Create: E2E-only frontend auth/session helper files as needed

- [ ] **Step 1: Introduce an E2E frontend session path**

Current frontend rendering depends on `auth0.getSession()` and `auth0.getAccessToken()` in `layout.tsx`.

Add an E2E-only path so Playwright can open the app as a seeded user without a live Auth0 browser session.

Constraints:

- reuse `UserProvider` token wiring if possible
- do not regress normal Auth0 behavior
- keep E2E mode explicit and env-gated

- [ ] **Step 2: Choose one bootstrap mechanism**

Implement one of:

- test-only cookie/session bootstrap
- E2E login route that fetches a backend-issued test token
- deterministic local token bootstrap consumed by the existing provider flow

Recommendation:

- prefer the smallest change that preserves the current app-shell/user-sync flow

- [ ] **Step 3: Verify frontend still syncs the current user**

Ensure the E2E path still drives:

- bearer token setup
- `usersApi.sync(...)`
- `userReady` settling

### Task 4: Add Deterministic External Fakes and Test Data Setup

**Files:**
- Create: fake-service files or containers used by `compose.e2e.yml`
- Modify/Create: backend env configuration for provider routing
- Create: E2E seed/migration utilities
- Review: existing backend DB/migration/data-source files

- [ ] **Step 1: Implement default fake external services**

Add only the fakes required for day-one gated flows, likely:

- LLM provider fake
- Jira fake if Jira is in release scope
- storage fake if a gated flow touches object storage

Each fake should support:

- deterministic success responses
- targeted failure modes for a small number of tests

- [ ] **Step 2: Route backend provider config to fakes in E2E**

Ensure the E2E stack uses fake service endpoints via env/config rather than test-time monkeypatching.

- [ ] **Step 3: Add migrations and deterministic seed**

Create setup utilities that:

- run migrations
- seed minimal fixture data
- return or expose stable user/project identifiers for Playwright helpers

The database must be recreated per run rather than cleaned incrementally.

### Task 5: Implement Global Setup/Teardown and Diagnostics

**Files:**
- Create: `e2e/src/global-setup.ts`
- Create: `e2e/src/global-teardown.ts`
- Create/Modify: diagnostic helper files

- [ ] **Step 1: Start the stack via `ComposeEnvironment`**

Setup should:

- start the compose environment
- wait for healthy services
- resolve runtime host/port values from Testcontainers
- make those values available to Playwright

- [ ] **Step 2: Run migrations and seed after readiness**

This should happen in setup, not in CI shell glue.

- [ ] **Step 3: Preserve diagnostics**

On failure, capture:

- Playwright traces
- screenshots
- backend logs
- frontend logs
- fake-service logs

Teardown should always clean up the environment even after failures.

### Task 6: Add the Initial Release-Critical Playwright Suite

**Files:**
- Create: `e2e/src/specs/*.spec.ts`
- Create: shared fixture/helper files under `e2e/src`

- [ ] **Step 1: Add the seeded-user auth entry flow**

Prove a seeded user can enter the app and land in a project through the E2E auth/session path.

- [ ] **Step 2: Add persistence-backed CRUD flow**

Add one critical test around test case creation or editing and verify the persisted result through the real backend path.

- [ ] **Step 3: Add one execution flow**

Cover one release-critical test run flow.

- [ ] **Step 4: Add one AI/provider-backed flow**

Run a real frontend-to-backend AI flow against the fake provider and verify both UI behavior and backend integration behavior.

- [ ] **Step 5: Add one permission boundary**

Use a lower-privilege seeded user to prove a meaningful authorization constraint.

- [ ] **Step 6: Add one targeted external failure case**

Switch one fake dependency into a failure mode and verify the product handles it correctly.

### Task 7: Wire the Release Gate into Verification

**Files:**
- Modify: root scripts and any CI-facing config files required for execution
- Review: existing repo workflow conventions

- [ ] **Step 1: Add one canonical verification command**

The repo should have a single command suitable for the release gate, for example an `npm run` entry that launches the full E2E harness.

- [ ] **Step 2: Keep the rollout conservative**

Document or configure:

- CI worker count
- retry policy if any
- artifact retention

Do not broaden this into a large on-every-commit suite in the initial rollout.

## Self-Review

- Spec coverage:
  - Testcontainers `ComposeEnvironment` orchestration is covered by Tasks 1 and 5.
  - Real-service auth and frontend bootstrap are covered by Tasks 2 and 3.
  - Deterministic external fakes and seeded data are covered by Task 4.
  - Initial release-critical browser coverage is covered by Task 6.
  - CI/release-gate verification is covered by Task 7.
- Placeholder scan:
  - The final E2E package location is still a decision between a new workspace and a root-level harness; implementation should choose the least invasive option after checking workspace conventions.
  - Exact fake-service files depend on which day-one external flows are selected first.
- Scope check:
  - This remains one implementation stream because all tasks support the single release-gate harness.
  - If the external-fake surface turns out to span many integrations, that portion may need a follow-on plan after the first release-critical flows land.
