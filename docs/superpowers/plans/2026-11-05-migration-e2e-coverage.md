# Migration E2E coverage plan

Status: planned local migration journeys J01–J20 and J22–J24 are implemented and
passing. CI and live integration coverage are deferred.

Execution preference: run locally for now. CI integration is deferred.

Track individual journeys, assertions, status and test mappings in the
[scenario checklist](2026-11-05-e2e-scenario-checklist.md). Prefer one complete
lifecycle over duplicate happy-path tests; use named steps and keep independent
roles and failure conditions separately runnable.

Local validation attempt (November 5, 2026): `corepack yarn typecheck` in
`e2e/` passed. `corepack yarn test` failed during Docker image dependency
installation with `ResourceExhausted: cannot allocate memory`, before any browser
tests ran. A retry with `COMPOSE_PARALLEL_LIMIT=1` failed for the same reason.
Establishing the local baseline therefore still requires resolving Docker build
memory pressure; these attempts do not establish a passing E2E result.

Resolved locally on November 5: created the dedicated `testsaurus-e2e`
docker-container builder using `e2e/buildkitd.toml` (`max-parallelism = 1`).
Running `BUILDX_BUILDER=testsaurus-e2e COMPOSE_PARALLEL_LIMIT=1 corepack yarn test`
from `e2e/` completed successfully: **18 passed, 6.7 minutes**, exit code 0.
Docker reported about 3.8 GiB of VM memory on this 8 GiB host. No Docker memory
allocation changes or application changes were needed. Use this builder for
subsequent local runs; its creation command is in `e2e/README.md`.

### Initial Identity/catalog batch — implemented November 5

- Added reusable per-test actors and project/folder/case fixtures with project and
  API-key cleanup. Stack setup explicitly bootstraps the admin before tests start.
- Added six access scenarios: reader read/denied mutation (including browser
  read), anonymous/outsider denial, direct resource IDs across projects,
  read-only/project-restricted API keys, key revocation, and membership removal
  invalidating bearer and API-key access.
- Added two persistence scenarios: member edits Gherkin/tags/metadata through UI,
  reloads and searches/filters persisted data; invalid API writes preserve prior
  catalog state.
- Used Latch on the signed-in `localhost:3000` tab to inspect selectors without
  saving project data. Restored the catalog page and disconnected. Automated
  mutation tests ran against the isolated stack on port 3300.
- Validation: E2E typecheck passed; **26/26 tests passed, no skips, 1.4 minutes**
  with cached images and serial builder, including all 18 original tests.
- Next at that checkpoint: UI run creation, mixed manual outcomes and catalog snapshot
  preservation; then seeded automated ingest/report/artifact coverage. Harness
  diagnostics and repeated clean-run reliability validation remain follow-up work.

### Journey consolidation — validated November 5

The [scenario checklist](2026-11-05-e2e-scenario-checklist.md) now records roles,
expected outcomes, test mappings, passing coverage and planned gaps. The successful
catalog edit/reload/search scenario joins project/case/manual-execution lifecycle
J01, retaining regular Member privileges. API-key restriction and revocation checks
join lifecycle J05. Separate roles and invalid writes remain independent. The
redundant outsider spot-check in J01 is owned by the fuller J03 denial scenario.
After consolidation, E2E typecheck and **24/24 local tests pass, no skips,
1.2 minutes** including cached stack setup/teardown. This supersedes the 26-test
count above without implying completion of the remaining journey extensions.

### Manual execution coverage — validated November 5

J01 now creates folders and explicitly selected manual runs through UI, verifies
run completion, and exercises both cancellation and confirmation of case deletion
before reloading the empty folder. J08 records passed, failed, skipped, and untouched
outcomes as a Tester. It checks independent step evidence/verdicts, persisted and
visible summary counts, and frozen titles/steps/evidence for both executed and
untouched items after Member catalog edits. The current product has no Blocked
execution status; the earlier plan's reference was incorrect and does not imply
that Skipped and Blocked are equivalent.

E2E typecheck and **25/25 local tests pass, no skips, 1.5 minutes**, including cached
stack setup/teardown. J09 seeded ingestion/report/artifact coverage is next. Latch
verified folder and manual-run form selectors without saving development data;
deletion confirmation was verified against owned data in the isolated UI test.

### Seeded native reports and artifacts — validated November 5

J09 is one six-step local lifecycle using versioned JUnit/Allure archives. It
ingests through a project-scoped API key; checks report totals, suite/behavior/
package trees, scenario mapping and deep links after reload; verifies exact native
and execution artifact bytes through backend and frontend proxy; replays the
archive without duplicate ingests/items/artifacts/generations; creates a second
build with different outcomes and verifies old results/report/attachment remain
intact; and checks outsider denial against real populated resources.

The fixture seeds only an owned new execution's trigger in the disposable DB to
represent delivered provider results. It rejects non-fixture projects, foreign
compose state, and executions with provider actor/repository/workflow/commit/run
identity. No production seed endpoint, auth bypass, GitHub dispatch or Jira comment
is introduced. Archives use title matching; reference/outline edge cases retain
their backend contract tests. Real GitHub dispatch/rerun and Jira-comment flows
are explicitly deferred at the user's request and are not claimed as covered.

J09 replaces five unseeded report-route tests; the separate anonymous report API
test stays. After fixing test selectors and view-loading waits, focused J09 and
the complete local suite pass: **21/21 tests, no skips, 2.0 minutes**, including
cached stack setup/teardown; E2E typecheck passes. The remaining planned local
journeys J14–J20 and J22–J24 are also implemented and pass in the full 33/33 suite.
J21 and J25 were implemented afterwards; the complete suite is now 52/52 (see the J21/J25 plan).

### Remaining planned migration journeys — validated November 5

J14–J20 cover membership/role transitions, reusable scenarios, Gherkin import,
dashboard editing/review, backup and cross-project restore, audit visibility, and
suite/folder moves and ordering. J22–J24 cover deterministic AI proposal review,
project knowledge retrieval/chat, and manually triggered scheduled backups. Each
journey has isolated fixtures and named checkpoints in the [scenario checklist](2026-11-05-e2e-scenario-checklist.md).
The local Jira, Gemini chat, and embedding fixtures use fixed sentinel credentials
and do not call live paid services. The complete suite passed 33/33 with no skips
in 1.8 minutes after E2E typecheck and backend build passed.

The journey assertions also found and fixed three application defects: moving a
case into another project's folder was permitted; restoring a backup into a new
project replaced its unique slug and test-case prefix; and a chat session carried
deleted knowledge references into later turns. Their regression assertions now
run as part of the E2E suite.

## Objective

Protect observable product behavior while ARCH-03–08 changes implementation and
ownership. Tests should survive a controller/use-case move and fail when a user
loses access, data, execution history, or a working workflow.

Start with critical journeys and cross-context seams. Endpoint count and browser
coverage percentage are not useful completion targets for this effort.

## Repository baseline

Inspected on November 5, 2026; initial planning used source inspection. The
subsequent local validation result is recorded above.

- `e2e/` already provides Playwright, production frontend/backend images,
  disposable PostgreSQL/pgvector, S3-compatible storage, and an HTTPS auth fixture.
- `e2e/tests/smoke.spec.ts` is active. J01 creates a project as admin, then creates
  and edits a Gherkin case as Member through UI, creates folders/runs through UI,
  reloads metadata/tags/content, checks search/filter results, records manual steps
  and verdict, and deletes through UI cancellation/confirmation. Membership/tag
  prerequisites, persistence verification and project cleanup use API;
  outsider denial is independently covered by J03.
- J09 checks native reports with populated fixture data, artifacts, replay and
  build history. Independent files retain anonymous artifact/report refusal,
  security headers and source-map checks. The former five unseeded report-route
  checks are superseded by J09's real data assertions.
- Authentication injects a test-owned SDK session and uses signed JWTs verified
  through JWKS. Interactive login, callback, and refresh are outside this coverage.
- Backend slice, contract, and opt-in PostgreSQL persistence tests already exist.
  Keep and extend them for transaction semantics and concurrency.
- `.github/workflows/build_and_test.yml` builds and runs workspace tests and
  architecture checks, but does not install/run the separate `e2e/` suite or
  explicitly invoke `test:migration:persistence`.
- The harness publishes fixed ports and shares generated/runtime files. It permits
  one stack per host at a time. More Playwright workers do not isolate test data.
- `fake-jira` currently returns generic success JSON. It is not a realistic
  Jira/Confluence contract fixture. There is no deterministic LLM/GitHub fixture.
- This checkout uses Node 24 and Corepack/Yarn 4; use its current scripts rather
  than older npm examples in the project guide.

## Coverage boundaries

| Layer | Responsibility | Examples |
| --- | --- | --- |
| Browser E2E | Real user actions through frontend, HTTP, auth, and persistence | Create/edit a case; record a verdict; view populated reports |
| HTTP integration | Real running API, guards, validation, DB, and storage | Scope matrix; ingest replay; invalid cross-project resource IDs |
| Persistence/contract | Owner contracts, rollback, locks, and compatibility | Restore rollback; snapshot isolation; concurrent execution updates |

Run browser and HTTP integration specs against the same isolated production stack.
Keep deep failure injection in backend tests. Browser assertions cannot establish
atomic rollback or correct locking. Architecture checks remain a separate gate.

## Prioritized coverage matrix

Each row is a coverage group, not a single long test. Use independent scenarios
with API-created prerequisites and UI actions for the behavior being tested.

| Priority | Group / owner | Required observable assertions | Main layer |
| --- | --- | --- | --- |
| P0 | Access / Identity | Owner, reader, outsider, anonymous, and project-scoped API key have expected read/write access; resource from project B cannot be used under A; revoked key cannot access protected data | HTTP + one browser permission flow |
| P0 | Catalog / Management | Create project/folder/case; edit Gherkin, tags and metadata; reload; search/filter returns the changed case; delete removes it; invalid writes leave prior data intact | Browser + HTTP |
| P0 | Manual execution / Execution | Create run through UI; persist step evidence and explicit verdict independently; reload; passed/failed/skipped/not-executed outcomes and summary agree; editing catalog afterward preserves the existing run snapshot according to current contract | Browser + HTTP |
| P0 | Results and artifacts / Execution + Identity + Platform | Ingest a small versioned result archive; populated report totals and scenario detail match it; authorized user downloads exact artifact bytes; outsider is denied; replay does not duplicate results | HTTP + browser report read |
| P1 | Membership / Identity + Management | Role change alters effective access; removed member loses access; project listing and direct resource links agree | HTTP + browser |
| P1 | Import / Management | Import a local Gherkin fixture with outline/examples; inspect created cases and executable rows; invalid import follows current failure contract; repeat-import behavior is explicitly pinned | HTTP + browser |
| P1 | Dashboards/review / D-01 | Seed known catalog and execution evidence; rendered counts and filters match; edits persist; stale revision is refused without overwriting another save | Browser + HTTP; rollback in persistence tests |
| P1 | Backup/restore / D-02 | Export and restore a representative project; catalog relationships, memberships, execution references, and stored files are usable afterward; no references leak to the source project | HTTP + browser spot checks; rollback in persistence tests |
| P1 | Audit / D-03 | Representative catalog/member change has the expected actor and project in authorized audit reads; outsider cannot query it | HTTP; transactional behavior in persistence tests |
| P2 | GitHub dispatch / Management + Execution + Identity | Deterministic provider fixture receives expected workflow/ref/selection; new build is separate from history; dispatch failure is visible; failed-only rerun preserves passing evidence | HTTP + browser |
| P2 | Intelligence | Deterministic provider boundary supplies model list, generation and streaming responses; authorized user saves generated cases; knowledge/chat remain project isolated; provider failure is recoverable | HTTP + selected browser flows |
| P2 | Scheduler / Platform + business owners | Trigger owned job deterministically; observe history/outcome; overlap and deleted-resource handling follow the current contract | HTTP + persistence |

P2 means later rollout, not permission to migrate those workflows without tests.
Promote each affected group before its owning migration replaces the legacy path.
Pin existing status codes, envelopes, snapshot timing, and failure behavior before
writing assertions; do not invent behavior to make a test convenient.

## Delivery sequence

### 1. Establish a reliable local baseline

1. Run the existing suite unchanged against a clean stack and record discovered,
   passed, failed, and skipped tests plus setup/test durations.
2. Retain current security gates. Replace report route-only confidence with a
   seeded report fixture in step 3 below.
3. Extract reusable actor, project, suite, folder, case, and run factories. Give
   every test its own project and identity where isolation requires it. Cleanup
   registered resources even when assertions fail; never depend on test order.
4. Make missing required runtime fixtures fail setup rather than silently skip.
5. Ensure startup failures and test failures retain service logs, HTML report,
   screenshots, and traces. Report assertion failures separately from stack startup.
6. Document the local command using Node 24, the `e2e/` lockfile, Chromium, and
   Docker. Run one isolated stack at a time and retain failure artifacts locally.
   Defer GitHub Actions integration until requested.

Exit: existing tests pass repeatedly on clean local stacks, with failures
diagnosable from artifacts.

### 2. Protect the migrated Identity and catalog surfaces

Implement P0 access and catalog coverage, including reader-denied mutation,
cross-project access by direct resource ID, and scoped/revoked API keys. Preserve
the existing smoke test while extracting independent scenarios; remove redundant
assertions only after equivalent coverage exists.

Exit: the local suite exercises both successful persistence and denied writes
through the real HTTP guard chain. Verify denied writes leave resources unchanged.

### 3. Protect Execution before ARCH-05 changes its implementation

Add UI run creation, independent step/verdict persistence, snapshot preservation,
and seeded ingest/report/artifact coverage. Remove fixed report IDs in favor of
factory-owned data. Assert meaningful headings, totals, result rows, and artifact
content; a rendered page alone is insufficient.

Exit: one manual lifecycle and one automated ingest-to-report lifecycle work end
to end, including a denied access and replay case.

### 4. Cover cross-context coordinators before ARCH-07 relocation

Add P1 membership, import, dashboards/review, backup/restore and audit scenarios.
Run the existing disposable-PostgreSQL persistence command explicitly locally and
extend owner-contract failure tests where a coordinator's transaction changes.

Exit: each relocated coordinator has a user-visible success scenario plus
appropriate backend failure/rollback evidence.

### 5. Add deterministic integration coverage alongside ARCH-06 and later work

Design provider fixtures before adding these browser flows. Keep real application
API requests intact; fake only external boundaries. Official provider endpoints
are deliberately pinned: use an isolated test-network proxy/transport seam or
adapter-level contract tests, and do not add arbitrary production base URLs.
Do not treat placeholder API keys or generic success JSON as working fixtures.

Exit: covered integrations pass without real credentials, public network calls,
paid model usage, or waiting for cron. Separately provisioned live-provider checks
can validate sandbox contracts outside the local regression suite.

## Execution policy and migration completion

- Local migration validation: architecture/unit checks, explicit persistence
  validation, and a small P0 browser/HTTP suite. Keep serial execution initially.
- Before migration milestones and release: run all implemented P1/P2 groups
  locally on a clean stack. CI and scheduled execution are deferred.
- Start with Chromium; add browsers only for a demonstrated compatibility need.
- Use accessible selectors and stable test IDs for complex editors. Await visible
  state or specific responses; avoid fixed sleeps and broad snapshots.
- Keep local retries disabled so failures remain visible. If a diagnostic rerun
  passes, record the initial failure as a reliability signal.
- Proposed budgets: under 10 minutes for P0 test execution, under 20 minutes for
  clean-stack local feedback. Measure first; optimize builds before adding workers.
- Each migration PR maps changed operations to coverage groups, runs the affected
  browser/HTTP tests and required persistence checks, and records results. A newly
  exposed behavior gap requires an assertion before the old implementation goes.
- Combine checks that share one coherent lifecycle into a complete journey with
  named steps. Keep unrelated roles/failure conditions and separate lifecycles
  independently runnable; avoid repeating assertions in a shorter duplicate test.

## First implementation batch

Deliver steps 1–2 first: a reliable local run, reusable isolated fixtures, and access/catalog
coverage. Then complete Execution coverage before migrating its runtime paths.
This produces a useful local regression suite early without waiting for comprehensive
AI, GitHub, scheduler, and backup fixtures.

### QA browser priority extension — validated November 5

The user clarified the E2E method: API calls prepare fixtures, verify persistence
and clean up; the action under test happens through UI. J01 now applies search,
tag and metadata filters through UI against an unrelated control. J29 uploads an
actual `.feature` file, then reloads plain and outline cases. J30 creates, renames,
adds/removes selected cases, searches and deletes a manual run through UI with
cancel/confirm checks. J31 creates an automated run through details, selection
and job assignment, then edits next-execution name/description/branch through UI
while preserving the original execution snapshot. The full mixed suite passed
37/37, no skips, in 2.4 minutes. API-only baseline journeys still require the
explicit browser extensions tracked in the checklist before claiming QA UI completeness.

### November 6 QA extensions

Converted AI generation, knowledge/chat, reusable scenario execution, dashboard
editing and backup restore to API preparation plus browser actions. Added review
queue and archival policy UI journeys. Focused runs passed, including restored
attachment bytes and frozen resolved reusable steps after catalog edits. New
execution snapshots resolve reusable calls via the public catalog facade; malformed
backup ZIP validation now returns 400. The final expanded suite passed 44/44 tests
with no skips in 1.9 minutes on November 6, 2026.

Completed the remaining browser conversions for membership role transitions,
audit history, suite/folder management and drag ordering, Cucumber Studio import,
and deterministic backup scheduling including owner deletion. Automated run creation
now selects a single outline row through UI. Added personal BYOK and system-model
enablement/default browser journeys, with exact model attribution in saved chat.

Validation: 44/44 E2E tests; E2E/backend typechecks; production backend build;
216 relevant backend tests; architecture ESLint/dependency graph. Graphify refreshed.
The schedule form now honors its Enabled checkbox when creating a schedule.
Cucumber fixture routing uses Identity's credential facade and rejects non-fixture
credentials at the local boundary. J21/J25 were deferred at this point and added later; no live integrations
or paid model calls were made in this batch. Local evidence/reports and credentials are excluded.

### Approved QA follow-up — validated November 6, 2026

Implemented the [execution evidence, filtering and import recovery plan](2026-11-06-e2e-qa-evidence-filters-import-errors.md).
J32 adds the notes/assignee/item-and-step attachment browser lifecycle, including
exact downloaded bytes and deletion. J08 now exercises outcome filters against
actual rows and unchanged stored results. J29 pins local-file duplicate creation;
J33/J34 cover malformed input, invalid outlines, corrected retry and partial-write
recovery. Folder import rejects unusable input before background/tag/case writes.

Final validation: **47/47 E2E tests passed**, no skips, **2.5 minutes**. E2E and
frontend typechecks passed; affected frontend suites passed 177 tests with seven
pre-existing skips. Production containers built/started; Graphify refreshed.
Preliminary full-run failures and corrections for live drag geometry, async report
registration and streamed-message persistence are recorded in the follow-up plan.
All original business assertions remain; local retries remain zero. J21/J25 were the only
deferred items at this point and were completed afterwards. The excluded AI recovery, dashboard breadth
and interactive-auth scenarios were not added.
