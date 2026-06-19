# E2E Testcontainers Release Gate Design

Date: 2026-06-03

## Summary

Adopt a release-gating end-to-end test harness built on `Playwright` plus `Testcontainers` for Node using `ComposeEnvironment`. The suite will run against an ephemeral full-stack environment per test run: real frontend, real Nest backend, real PostgreSQL, and deterministic fake external services.

This design explicitly avoids backend mocking for product behavior. The backend must execute its real HTTP, persistence, authz, and application logic paths. Only external dependencies such as Auth0, LLM providers, Jira, and object storage may be replaced with E2E fakes or test-mode adapters.

## Goals

- Create a deterministic release-gate E2E environment per run.
- Exercise the real browser to frontend to backend to database path.
- Avoid backend mocks for core product behavior.
- Isolate external dependency behavior behind deterministic fakes.
- Keep the initial release gate intentionally small and stable.
- Make failures diagnosable through collected traces and service logs.

## Non-Goals

- Building broad regression coverage on day one.
- Replacing backend integration tests or frontend component tests.
- Testing real third-party infrastructure in the release gate.
- Running watch-mode or developer-mode servers in CI.
- Covering every UI interaction or visual regression path.

## Current Problem

The repo already has unit and integration-oriented tooling through `Vitest` in both `frontend` and `backend`, but it does not yet have a dedicated release-gating browser harness that validates the deployed integration path through real services in an isolated stack.

Without a deterministic full-stack E2E environment:

- frontend-backend contract issues can escape lower-layer tests,
- authentication and authorization behavior is harder to validate in browser flows,
- external integration behavior is either untested or overly coupled to live services,
- and CI failures become harder to reproduce because environment ownership is split across shell orchestration and ad hoc app startup.

## Decisions

### 1. Use Playwright as the browser E2E runner

`Playwright` is the sole browser E2E runner for this release gate.

Reason:

- It is well-suited for real browser flows.
- It provides traces, screenshots, videos, and useful CI diagnostics.
- It can remain focused on user journeys while environment lifecycle is handled elsewhere.

### 2. Use Testcontainers `ComposeEnvironment` for environment lifecycle

The E2E stack is started and destroyed by `Testcontainers` for Node using `ComposeEnvironment` with a dedicated E2E compose file.

Reason:

- The environment remains visible as a multi-service topology rather than hidden in test code.
- The test harness owns lifecycle, isolation, readiness, and teardown.
- Local and CI runs can use the same orchestration model.

### 3. Run a production-like app stack

Frontend and backend must run as built applications inside containers rather than watch-mode processes.

Specifically:

- frontend runs the built Next application
- backend runs the compiled Nest application
- postgres is ephemeral for the test run

Reason:

- Release-gate confidence depends on deployment-like startup and runtime wiring.
- CI should validate actual service boundaries rather than in-process shortcuts.

### 4. Use real backend behavior with limited external substitution

The backend must not be mocked for product behavior.

Allowed substitutions are limited to external dependencies such as:

- Auth0
- LLM providers
- Jira
- object storage

These should be replaced by deterministic E2E fakes or test adapters.

Reason:

- The gate should validate the real backend request, authorization, persistence, and orchestration paths.
- External systems are the main source of flake and nondeterminism.

### 5. Use backend-supported E2E auth mode

Authenticated Playwright flows should rely on a test-only backend auth mode rather than a live Auth0 tenant.

The E2E auth path should still resolve a real application user, project membership, and role/permission state.

Reason:

- This removes a flaky external dependency.
- Authorization behavior is still exercised through the real backend path.
- Seeded test users can be used consistently across flows.

### 6. Start with a narrow release-critical suite

Day one scope is 5-8 release-critical journeys only.

Reason:

- A release gate must be reliable before it becomes broad.
- Small deterministic scope is more valuable than large flaky scope.

## Target Design

### E2E package structure

Create a dedicated E2E harness area, either a top-level `e2e/` package or a dedicated workspace, containing:

- Playwright config
- `globalSetup`
- `globalTeardown`
- compose file and related config
- migration and seed helpers
- auth/session helpers
- fake-service helpers
- release-critical Playwright specs

The separation of concerns is:

- `Testcontainers` owns environment lifecycle
- setup utilities own data readiness
- Playwright specs own user journeys

### Service topology

The dedicated E2E compose topology should include:

- `postgres`
- `backend`
- `frontend`
- fake external services needed by release-critical flows

Initial fake services should default to:

- fake LLM provider
- fake Jira provider if Jira-backed generation is in release scope
- fake storage service if object storage is touched by a gated flow

Auth may be implemented as a backend E2E mode rather than a standalone fake Auth0 service if that keeps the path simpler and more deterministic.

### Startup and readiness

`globalSetup` starts the `ComposeEnvironment` and waits for readiness before any specs run.

Readiness requirements:

- postgres reports healthy and accepts connections
- backend reports healthy and confirms DB connectivity
- frontend serves successful HTTP responses

The design must not rely on fixed sleeps.

### Migration and seed flow

After service readiness, setup runs:

- database migrations
- deterministic seed logic

Seed data should include only the minimum stable fixture set required for gated flows, such as:

- one project
- at least two users with different roles
- representative folders and test cases
- minimal generation profile or knowledge/profile data needed by gated flows

The database must be recreated fresh for each run rather than incrementally cleaned.

### Auth flow

Playwright tests authenticate using the backend E2E auth mode.

The mechanism may be:

- a test-only login endpoint,
- a signed local test token,
- or a controlled header/cookie bootstrap path

but the result must be a real application session for a seeded user.

The chosen mechanism must still exercise:

- request authentication
- user resolution
- membership lookup
- authorization checks

### External dependency behavior

Default fake external behavior should be simple and deterministic.

For a small number of release-critical scenarios, the harness should also support switching a fake into targeted failure modes, such as:

- provider timeout
- provider error response
- invalid payload from dependency

These controls should be available only in E2E mode and should be explicit from the test harness.

### Playwright execution model

Playwright runs outside the service containers and targets the frontend URL exposed by the E2E environment.

It should:

- use conservative worker settings in CI,
- persist traces and screenshots,
- and avoid cross-test coupling.

Parallelism should be enabled only where data isolation is explicit. The default release-gate stance should prefer determinism over maximum speed.

## Initial Release-Gate Scope

The initial suite should stay within 5-8 tests. Candidate flows:

- authenticated entry into a seeded project
- create or edit a test case and verify persistence
- execute one test run flow
- complete one AI generation flow through the real backend with fake provider output
- validate one role/permission boundary using a lower-privilege user
- force one targeted external failure and validate product handling

Every test must prove:

- a real user-visible capability, and
- either a backend state change or a backend integration path

## CI Shape

The release-gate job should:

- install dependencies
- build required artifacts or images
- run the Playwright suite, which triggers `globalSetup`
- collect Playwright artifacts and container logs
- tear down the environment through `globalTeardown`

The orchestration logic should live with the E2E harness rather than being duplicated in CI shell steps.

This suite should not be expanded into a broad on-every-commit gate until stability is established.

## Risks

### E2E auth path drifts from production auth assumptions

If the E2E auth mode bypasses too much logic, the suite may produce false confidence.

Mitigation:

- Keep the bypass narrow.
- Reuse the real user resolution and authorization path.
- Document exactly what is substituted.

### Fake external services become unrealistic

Oversimplified fakes can hide integration assumptions.

Mitigation:

- Keep default responses minimal but realistic.
- Add targeted failure scenarios for the release-critical integrations.
- Validate payload shapes at the fake boundary where practical.

### Test data coupling creates flake

If tests mutate shared seeded data without isolation, parallel or repeated runs may become unstable.

Mitigation:

- Use a fresh database per run.
- Keep each test independent.
- Add isolated data helpers only where seed data is insufficient.

### CI runtime grows too quickly

A release gate can become slow if scope expands before the harness stabilizes.

Mitigation:

- Hold day one to 5-8 tests.
- Treat new E2E additions as release-scope decisions, not default coverage.

## Testing Strategy

- Verify `globalSetup` can start the E2E stack and establish readiness.
- Verify migrations and seed complete successfully against the ephemeral database.
- Add a small smoke test for fake-service mode switching.
- Run release-critical Playwright journeys with traces enabled in CI.
- On failure, retain frontend logs, backend logs, fake-service logs, screenshots, and traces.

## Acceptance Criteria

- A Playwright-based E2E harness exists for release-gating.
- The harness starts an ephemeral full-stack environment using `Testcontainers` `ComposeEnvironment`.
- Frontend, backend, and postgres run as real services in the test environment.
- Core product behavior is exercised without backend mocking.
- External dependencies are replaced only through deterministic E2E fakes or narrow test adapters.
- Authenticated browser flows run without dependence on a live Auth0 tenant.
- The initial suite remains limited to 5-8 release-critical journeys.
- Failures produce enough artifacts and logs to diagnose the failing layer in one pass.
