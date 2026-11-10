# Isolated browser release gate

## Prerequisites

The browser tests run on your machine; Docker only hosts the application stack they
test. Before the first run you need:

- **Docker with Compose v2**, installed and with the daemon running. No images, volumes
  or databases need to exist; the harness pulls and builds everything it uses.
- **Node 24+ and npm.**
- **`openssl` on the command line.** Setup calls it to create a throwaway TLS certificate
  for the fake identity provider. macOS and most Linux distributions include it; on
  Windows use WSL or Git Bash.
- **Internet access** to pull images (Postgres with pgvector, RustFS, `node:24-alpine`)
  and npm packages. A corporate proxy or VPN may need Docker configured for it.
- **Free host ports** `3300`, `3301`, `3900`–`3905` and `35432` (loopback only).
- **Enough Docker memory.** About 4 GiB or more is recommended. A Docker VM of roughly
  3.8 GiB failed while installing dependencies, so use the serial builder below if yours
  is smaller.

Not needed: a root-level install, an application `.env`, a database, object storage, or
any credentials. `e2e/.env.smoke` is only for the opt-in live smoke tests.

Then, from this directory:

```sh
npm ci
npm run install:browsers
npm run typecheck
npm test
```

The first run is slow (about 19 minutes in one cold run) because it builds the backend
and frontend images; later runs reuse cached layers and the tests themselves take a few
minutes. Teardown removes the containers the run created. (The repository also keeps a
`yarn.lock`; the commands above are the ones used in CI and in the validation runs.)

The harness builds production backend/frontend images and starts its own ephemeral
PostgreSQL, S3 and HTTPS identity fixtures. Its host ports are loopback-only: 3300,
3301, 35432 and 3900–3905. Keep them free. It does not use application .env
files or an existing database. Setup generates a short-lived self-signed test
certificate; only the fixture containers trust it through NODE_EXTRA_CA_CERTS.
Teardown removes the owned compose project and generated certificate material.
Run one harness instance at a time; runtime-state and published ports are shared.
`E2E_STATE_DIR` moves the runtime state (default `$TMPDIR/testsaurus-e2e`), and
`E2E_TIMEOUT_FACTOR` (default 1) scales the default test and expect timeouts for slow
hosts. Teardown saves every service's log to `artifacts/compose.log`. After a killed
run, `scripts/ci-cleanup.sh` removes leftover `testsaurus-e2e-*` projects and per-run
images and checks the ports are free.

The historical minio service name now uses the same pinned RustFS S3 fixture as the
startup harness because the old MinIO image could not be pulled. The fixture uses
[documented RustFS environment variables and readiness endpoint](https://docs.rustfs.com/en/installation/container/docker).
This does not change production storage configuration.

The smoke test uses a test-owned Auth0 v4 stateless session and an RSA-signed access
token. The production frontend SDK decrypts the session; the backend verifies the
real signature, issuer and audience through the HTTPS JWKS fixture. No production
auth bypass or real provider credentials are introduced. Interactive provider login,
OAuth callback/refresh and external integration behavior are not covered here.

QA journey policy: use API calls for prerequisite data, independent persistence
checks and cleanup. Perform the action under test in the browser: create, edit,
delete, upload a feature file, select cases, search and apply filters. Separate HTTP
authorization regressions remain API security checks and are not counted as proof
of a browser workflow. Existing API-only journeys need browser extensions before
being described as complete QA UI coverage.

J01 creates a project as admin through the UI, then switches to a regular Member
to create a folder/case, edit Gherkin/tags/metadata, reload, search/filter, create a
manual run with explicit case selection, record step evidence and verdict, reload,
and cancel/confirm case deletion through UI. API calls prepare membership/tag
prerequisites, verify persistence/filters, and clean up the project. Named steps
identify failing checkpoints.

J08 uses a Tester identity to record passed/failed/skipped outcomes while leaving
one case not executed. Step evidence alone must not set the verdict. Reloaded UI
counts and the API summary must agree. Member edits to the live catalog afterward
must preserve both executed and untouched snapshot titles, steps and evidence.
The current product has no Blocked execution status; Skipped is tested explicitly.

J09 uploads versioned fixture archives to the real ingest endpoint, verifies
populated report views/scenario detail, downloads exact attachment bytes through
backend and frontend proxy, verifies replay deduplication and build history, and
checks outsider denial. It replaces five unseeded report-route checks. Anonymous
report access remains an independent test.

GitHub dispatch/reruns and Jira comments are deferred. J09 seeds only its owned
execution's trigger in the disposable database to represent already-delivered
results, without a commit, GitHub actor, repository, workflow, run ID or credentials.
`src/report-fixture.ts` restricts this to the owned E2E compose stack and fixture
project/execution. It adds no production endpoint or auth bypass. Archive source
and optional regeneration instructions live in `fixtures/reports/v1/`; Python is
only needed to regenerate the checked-in archives, not to run tests.

The access/validation tests cover Tester read access and denied writes,
anonymous/outsider denial, direct resource IDs across projects, a complete API-key
scope/project-restriction/revocation lifecycle, membership removal, and rejected
invalid writes. Shared happy paths are consolidated; distinct roles and failure
conditions remain independent. Source-map, security-header, artifact-auth and
report-route checks also run. This remains focused product/security coverage.
Setup explicitly bootstraps the admin identity before workers start. Tests revoke
their keys and delete their projects; teardown removes the disposable database.

J14–J20 and J22–J24 exercise membership transitions, reusable scenarios, imports,
dashboards, backup/restore, audit attribution, suite/folder moves, AI generation,
knowledge chat, and scheduled backups. J22 uses a local Jira issue (`E2E-123`) and
Jira/LLM/embedding fixtures; J23 uses the deterministic LLM/embedding fixture.
The E2E-only model route requires both `E2E_LLM_FIXTURE=true` and the fixture key,
and routes to the fixed local `fake-llm` service. Tests do not make paid provider
calls. The project backup schedule is triggered directly, so the suite never waits
for a cron interval.

See the [scenario checklist](../docs/superpowers/plans/2026-11-05-e2e-scenario-checklist.md)
for journey IDs, assertions, roles, gaps, status and test mappings. Add new checks
to the existing journey when they share its lifecycle, then remove superseded tests
only after retaining their unique assertions and verifying the replacement.

For selector exploration, Latch can reuse the signed-in development tab on
`http://localhost:3000`. The automated suite continues to use its disposable
`http://127.0.0.1:3300` stack and test-owned auth; setting `E2E_BASE_URL` alone does
not turn this harness into a development-server runner. No real login/session is
copied into the tests. Title, Tags, search, editor, and metadata selectors were
checked in the signed-in tab without saving a case there.

Validation on November 6, 2026: E2E typecheck passed and the complete suite passed
**47/47 tests with no skips in 2.5 minutes**, including stack setup/teardown with
cached images and the serial builder. This is one successful run of this revision,
not a flakiness benchmark. Earlier baselines were 37/37 in 2.4 minutes and 33/33
in 1.8 minutes.

On Docker engines with limited memory, use a dedicated serial builder:

`COMPOSE_PARALLEL_LIMIT=1` alone did not prevent dependency-install memory
failures on a local 3.8 GiB Docker VM. The dedicated builder below also limits
BuildKit execution to one step at a time through `buildkitd.toml`. This
configuration completed all 18 tests locally on November 5, 2026 without
increasing Docker's memory allocation. Create the builder once; reuse the test
command on subsequent runs. It does not change your default builder.

```sh
docker buildx create --name testsaurus-e2e --driver docker-container \
  --driver-opt default-load=true --buildkitd-config buildkitd.toml
BUILDX_BUILDER=testsaurus-e2e COMPOSE_PARALLEL_LIMIT=1 corepack yarn test
# After validation, optionally remove only this dedicated builder:
docker buildx rm testsaurus-e2e
```

Reports and failure artifacts are ignored under playwright-report/ and artifacts/.
Some early compose failures clean their containers before logs can be collected;
setup.log collection is best effort. Reproduce an owned stack with Docker Compose
when a failure occurs before Testcontainers can attach log consumers.

The priority QA browser coverage includes real `.feature` file upload (J29),
manual run creation/editing/selection/deletion (J30), and automated run creation
through phased-job assignment plus next-execution configuration editing (J31).
J01 applies search, tag and metadata filters through UI against a control case.
API calls seed prerequisites and verify persisted results for these journeys.

November 6 focused browser runs additionally passed AI proposal review/edit/save,
knowledge file upload/chat/delete with cross-project isolation, dashboard widget
filter/layout editing, backup restore with exact attachment bytes, reusable-step
snapshot preservation, review queues and archival policy lifecycle. These extensions
passed in the complete 44/44 run. Archival ages only owned fixture runs
in the disposable database using `src/lifecycle-fixture.ts`.

The Cucumber browser journey uses the local `fake-cucumber` provider through the
real backend adapter, previews two scenarios and chooses a custom destination.
The personal model-card journey creates a sentinel BYOK card and selects it in
browser chat. A separate admin journey checks disabled system-card selection,
enablement, platform default and persisted chat attribution. Its guarded database
cleanup restores a null initial default, which the public settings API cannot do;
all actions under test use UI and ordinary deletion then uses the API.

All ten requested migration journeys (J14–J20 and J22–J24) now exercise their main
lifecycle through UI. Independent authorization, invalid-write, replay and stale
revision checks remain HTTP tests. Backend build/typecheck and architecture checks
passed, together with 216 relevant backend tests. GitHub dispatch and Jira comment
delivery were completed in a later follow-up (below); personal-card metadata editing has no UI control and is
not claimed as browser coverage.

The November 6 follow-up adds J32 browser evidence lifecycle (notes, assignee,
item/step attachments, exact-byte preview/download and deletion), actual outcome
filtering in J08, same-file duplicate imports in J29, and J33/J34 malformed/partial
feature import recovery. API calls prepare/verify data; the actions use UI. Folder
imports reject unusable input before writing background/tags/cases. Duplicate
local-file uploads create new cases; failed-only retry avoids recreating earlier
successful cases. Cucumber Studio source-ID replay remains a separate contract.

The final expanded suite passed 47/47 with no skips in 2.5 minutes. E2E/frontend
typechecks passed; relevant frontend suites passed 177 tests with seven existing
skips. Earlier integrated runs exposed drag geometry and report/chat persistence
timing issues; the detailed follow-up plan records their fixes. No blanket retries
or business-assertion removals were added. GitHub/Jira journeys were added afterwards (see below).

## GitHub and Jira journeys (Nov 6, 2026)

The stack adds a stateful `fake-github` (`e2e/fixtures/fake-github.cjs`) and an extended
`fake-jira` (`e2e/fixtures/fake-jira.cjs`, E2E-123 unchanged). Both expose test-only
`/__control/*` endpoints scoped per owned repository or issue (reset, rejection rules,
sanitized request log) and answer unimplemented routes with a loud 404.

GitHub calls are redirected to the fixture only when the backend runs with
`E2E_GITHUB_FIXTURE=true` **and** the request carries the exact sentinel token
`e2e-fixture-github-token`; the flag alone never redirects a real token. Jira keeps its
system-owned `JIRA_BASE_URL`, which `compose.e2e.yml` resolves to the fixture unless
`E2E_JIRA_BASE_URL` is set. The fixtures do not execute workflows: the runner callback
is driven explicitly through the production ingestion endpoint.

Fixtures: `githubRun()` (`src/github-fixture.ts`) registers an owned fake repo and
prepares token, project owner, suite workflow and automated run; `jiraIssue()`
(`src/jira-fixture.ts`) registers an owned issue and, on teardown, deletes every
comment/attachment the test created through the Jira API and reads back that they are gone.

Journeys: `github-dispatch` (dispatch, correlation despite an unrelated run, ingest,
native failed-jobs rerun on the same run/execution, fresh-build history),
`github-stop-sync` (one cancellation, slot held until provider confirmation),
`github-settings` (PAT connect/disconnect in Settings → Integrations),
`jira-delivery` (exact comment/attachment bytes, missing ticket, rejected comment,
re-post is a new delivery) and `jira-fetch` (personal PAT, missing ticket, outage and
retry). The full suite passed 52/52. Known gap, not asserted as expected behavior: a
Jira attachment upload failure is silent. Partial-delivery recovery is a product
feature and is not built.

### Live Jira smoke (opt-in)

`npm run test:smoke:jira` runs `smoke/jira-live.smoke.spec.ts` against a real Jira
Server/Data Center issue. It is excluded from `npm test`. Fill the gitignored
`e2e/.env.smoke` (`SMOKE_JIRA_BASE_URL`, `SMOKE_JIRA_PAT`, `SMOKE_JIRA_ISSUE`); never
commit or paste credentials. The test preflights permissions, fetches the issue through
the UI, posts one uniquely marked comment and attachment, verifies them by read-back,
then deletes only what it created (recorded by ID or matched by marker) and confirms the
issue's original comments and attachments remain. `e2e/.smoke-ledger.json` (gitignored,
credential-free) lists created IDs for recovery if the process is killed. The backend runs
in Docker and must be able to reach the Jira host. A live GitHub smoke is not implemented.

## CI

`.github/workflows/e2e.yml` runs this suite (`npm run test:ci`) on GitHub-hosted
`ubuntu-latest` for every non-draft PR to `master`, `dev` and
`release/refactor-hexagon-arch`, on pushes to those branches, and by manual dispatch
(Actions tab → "E2E release gate" → Run workflow, or `gh workflow run e2e.yml --ref
<branch>`; GitHub lists it there once the file is on the default branch). It builds the
same isolated Compose stack, needs no secrets, and runs with one worker and no retries.
CI layers `compose.e2e.ci.yml` on top (`E2E_COMPOSE_OVERRIDE`) to reuse image layers
through the Actions cache; a PR reads its own cache and its base branch's. The
Playwright report, `compose.log` and failure evidence (traces, videos, screenshots) are
uploaded as the `e2e-results-<attempt>` artifact for 14 days. The live smoke specs
(`e2e/smoke/`, real GitHub and Jira) run separately in `.github/workflows/live-smoke.yml`
with tokens from repo secrets; see `docs/ci/e2e-ci-audit.md`. The first hosted run (no cache) passed 66/66 in about 9
minutes for the whole job. Results are advisory: the free plan has no required checks.
See `docs/ci/e2e-ci-audit.md`.
