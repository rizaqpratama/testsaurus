# Issue #184: Native Allure reports per execution build

## Outcome and scope

Deliver `/projects/[projectId]/test-runs/[runId]/reports?build=N` with an
overview, suite/scenario explorer, search/filter/sort, paginated results, and
scenario evidence. Generate the native report asynchronously from retained raw
Allure inputs. Use local project **1**, run **142**, as the real-data sample.

Keep #184 as one end-to-end feature with three workstreams: durable inputs and
schema; generation and APIs; native explorer and integration coverage. Producer
changes in the runner/common-base repositories are part of the delivery where
needed for correct identity and evidence. Cross-build trends and Allure plugin
parity remain follow-up work.

This document records the original plan and the implementation checkpoint.
The initial planning phase made no application changes. Implementation now
exists on `feat/allure-reporter`; current operational details are maintained in
[`docs/backend/modules/test-run-reports.md`](../../backend/modules/test-run-reports.md).

## Resume checkpoint — 23 October 2026

- Saved implementation: commit `78c49a3` (`save progress`). Native UI, retained
  sources, report schema, durable worker, APIs, ingestion/rerun fences, and
  historical import are present. Local run 142/build 4 was imported from
  generated HTML as explicitly transformed evidence, without re-ingesting
  Results: 66 scenarios, 64 passed, 1 failed, 1 broken.
- Resumed after branch work on #186. Additional fixes prevent uncorrelated
  legacy ZIPs from publishing as native reports, bound actual legacy ZIP
  inflation, require GitHub attempt numbers after a rerun, sanitize nested retry
  evidence and workflow links, and keep rerun headers tied to current context.
- Runner work is isolated in sibling worktree
  `qa-qax-runner-scripts-allure-reporter`, branch `feat/allure-reporter`, based on
  `draft/186-ingest-parity`. Common-base's current 0.3.49 branch already includes
  the required labels and automated-sync guard. Consumer lockfile remains
  0.3.46; release/deployment and a fresh CI run remain rollout work.
- Earlier validation covered focused backend, frontend and isolated PostgreSQL
  suites plus the local browser sample. Resumed edits are checked with backend,
  frontend and shared typechecks; no new tests or CI runs were requested during
  the resumed implementation turn. See the operational guide for opt-in
  PostgreSQL coverage and rollout instructions.

## Evidence inspected

| Source | Revision or observation |
| --- | --- |
| Testsaurus | `85e5c36d9e9c9f110335037ff11eeb440f0ac47a` |
| Local runner | `/Users/ekkisyam/Workspace/qa/qax/qa-qax-runner-scripts`, `08916845f053491c18264995e257b1f5310e1999` |
| Local common-base | `/Users/ekkisyam/Workspace/qa/python/common/qa-common-base---py`, `8577d0d33b84b3db8117f4c34528219e71a46a16` |
| CI workflow | `ninja-van/qa-cs---py/.github/workflows/run-test.yml` at `456e25f63f2b977993d80ea0c202dd614681a2d7` |
| CI execution | [39196888994](https://github.com/ninja-van/qa-cs---py/actions/runs/39196888994), GitHub attempt 1, branch `master` |
| Local browser | Run 142, **Daily Regression CS CRM**: build 4 current, 66 executed, 64 passed, 2 failed; build 3 passed; outline children, failures, screenshots, and request/response attachments visible |
| CI log | `Ingesting Testsaurus run reports: run-plan/39196888994/nv_reports.zip` |
| GitHub artifacts | `allure-report` contains generated `index.html`; separate `junit-xml` and `pytest-report` artifacts. The workflow does not upload raw Allure results to GitHub. |
| Downloaded report inspection | `gh run download --name allure-report` yielded a 7,090,039-byte single-file HTML report with 883 embedded files: 66 scenario JSON records and 787 attachment files. Outcomes: 64 passed, 1 failed, 1 broken. All 66 scenario records have `testStage`; none have populated before/after stages. |

The CI workflow was fetched at its recorded commit through `gh`; local runner
and common-base revisions are inspected working copies, not proven versions
installed in that historical CI execution. The raw MinIO ZIP was located by
its logged key but has **not** been retrieved or verified to still exist.

Follow-up inspection downloaded the GitHub artifact to a private temporary
directory and decoded its embedded data as inert text without executing the
HTML. GitHub's ZIP packaging contains the generated single-file report, not
the raw `*-result.json`/`*-container.json` source layout. Nevertheless, the
embedded scenario records, failures, steps, parameters/labels, and attachment
files provide a usable real-data reference for the native UI and sanitized
fixtures. They establish the 64 passed / 1 failed / 1 broken baseline. This
sample does not establish fixture-container coverage or lossless recovery of
raw evidence; synthetic fixtures must cover those cases. Keep production report
generation based on the raw ZIP ingestion contract.

Input semantics follow the official [result-file format](https://allurereport.org/docs/how-it-works-test-result-file/)
and [container-file format](https://allurereport.org/docs/how-it-works-container-file/).

## Current producer-to-consumer contract

```text
Testsaurus dispatches run ID, selected refs, and execution job-plan YAML
  -> qa-cs---py workflow sets BUILD_NUMBER = github.run_id
  -> qa-qax-runner-scripts prepares/restores and executes per-job workdirs
  -> common-base nv_runner invokes pytest with JUnit and Allure output
  -> Phase D merges job reports into nv_reports/
  -> MinIO qa-reports/{PLAN_KEY}/{BUILD_NUMBER}/nv_reports.zip
  -> POST /api/v1/runs/ingest with runId, qaReportsArtifact, idempotencyKey
  -> Testsaurus applies results and attaches selected Allure evidence
```

Findings that affect implementation:

- The runner's `run.sh::ingest_testsaurus_run_reports` currently sends a fresh
  UUID idempotency key on each invocation. It does not send `githubRunId`,
  GitHub attempt, branch, or commit. `BUILD_NUMBER` is a GitHub run ID; it is
  **not** Testsaurus's build number (`executionIndex`).
- `resolveIngestExecution` falls back to the current execution, even when a
  supplied GitHub run ID cannot be found. This can misroute historical or late
  callbacks. Stronger routing must protect both result writes and report data.
- `merge_reports.py::merge_allure_results` flattens job inputs and prefixes
  colliding filenames without rewriting JSON references. Directory identity and
  fixture/attachment references can already be lost before ingestion.
- Restored per-job archives and failed-only reruns may carry earlier evidence
  into a later GitHub attempt. Allure cleanup is optional in `nv_runner`.
- Common-base stamps JUnit `tcRefId`, including outline row identity, through
  `nv_testsaurus_junit.py`. It also has per-scenario Testsaurus updates through
  `nv_lifecycle.py` and `nv_testsaurus_service.py`; those incremental updates
  are a separate path from final ZIP ingestion.
- Both ZIP transports converge in `completeGithubZipIngest`. The complete
  ingest still requires JUnit: `finalizeGithubResults` rejects empty `results`,
  despite an earlier parser check admitting some outline-only inputs. Preserve
  accepted JUnit behavior; Allure-only result ingestion is outside this change.
- Current Allure normalization loses metadata/fixtures and flattens steps.
  `zipByBasename` cannot reliably distinguish colliding attachment paths.
- `TestRunPageTabs` already has Results, Review, and Settings. Reuse this
  navigation and the existing execution history rather than planning against
  the older navigation described in the issue.
- The scheduler records cron executions but its runner has no durable claim,
  lease, or restart recovery suitable for report generation.
- Database schema uses registered TypeORM migrations with `synchronize: false`.
  Archival calls `TestRunsService.remove`; its cleanup currently covers item
  artifacts, so report-owned objects need explicit lifecycle integration.

## Decisions

### Build, execution attempt, source, and generation are distinct

Use four identities:

1. **Build:** `(testRunId, executionIndex)`, the public URL identity.
2. **Execution attempt:** the backend dispatch fence plus native GitHub
   `run_attempt`. Rotate the fence for a new full dispatch; preserve it for a
   native failed-job rerun, whose frozen producer inputs cannot change. GitHub
   run IDs and attempt numbers remain distinct from the public build number.
   See the 2026-10-28 integration update below.
3. **Source revision:** the digest of the retained ZIP plus manifest version,
   bound to an execution attempt. A replacement input creates a new revision.
4. **Generation:** source revision plus parser/generation version and generation
   request identity. Retry delivery of one job cannot create another report.

Reports describe execution-time evidence. Later edits to cases, embedded
scenarios, or next-execution settings do not rewrite a ready report. Matching
is recorded against the execution snapshot; links to existing source cases
are optional and may become unavailable after deletion.

### Retain raw evidence; index a native model

Copy accepted source bytes into Testsaurus-owned immutable storage, including
for `qaReportsArtifact`. Referencing the producer's mutable key alone is not
enough: GitHub reruns keep `run_id` while increasing `run_attempt`, and the
current plan ZIP key can be overwritten.

Keep a private source ZIP and entry inventory for regeneration; put searchable
scenario summaries and normalized detail records in PostgreSQL. Store extracted
attachments under immutable source/bundle paths. Publish an entire generation
through one pointer update after all required records/assets are complete.

### Use a PostgreSQL-backed worker

Add a focused report job worker using existing PostgreSQL and Nest lifecycle
hooks. Claim jobs using `FOR UPDATE SKIP LOCKED`, leases, heartbeats, bounded
concurrency, and retry backoff. Poll on startup and periodically thereafter.
Persist jobs in the same transaction as source association; a process-local
notification can wake the worker but is not the queue. No Redis dependency is
needed for this feature.

### Make totals explicit

Preserve every distinct raw result attempt. Exact repeat deliveries do not add
attempts. Scope identity to the source bundle/job, retaining original Allure
UUID separately. Conflicting content for one UUID produces diagnostics and
distinct records rather than an arbitrary overwrite.

Group retries only when a reliable identity exists: bundle/job plus `historyId`,
with a parameter identity consistency check. A conservative fallback may use
full name and non-excluded parameters when unambiguous; title alone is never
enough. Missing/ambiguous identities stay separate. Order attempts by valid
execution timestamps with a stable source-path tie-breaker and disclose that
fallback when timestamps are unavailable.

Overview totals count each group's final outcome, with raw attempt count shown
separately and attempts accessible in details. Parameterized rows remain
distinct; structural outline parents never add executions. Preserve flaky,
muted, and known flags; show how many results are muted rather than silently
removing them from the native outcome totals. Duration means available result
stop minus start; elapsed report span and sum of scenario durations receive
different labels because parallel jobs can overlap.

Keep the existing Results status mapping: Allure `broken` currently maps to
Testsaurus `failed`, and `unknown` to `error`. Reports retain all five original
outcomes and explain potential differences from Results. No change to existing
dashboard measurements is included.

## Delivery sequence

### 1. Establish the source contract and capture a safe sample

- Use the downloaded `allure-report` embedded data as the verified scenario/UI
  reference. The artifact is sufficient to begin sample-driven work; missing
  raw MinIO evidence is a backfill/transport-validation constraint.
- Retrieve `qa-reports/run-plan/39196888994/nv_reports.zip` through configured
  storage access. Inspect the archive without executing HTML or other contents.
  Inventory results, containers, attachment references, retries, and collisions.
- Verify source identity against run 142/build 4's GitHub run and execution
  timestamps. Do not infer ownership solely from a supplied storage key.
- Create small synthetic fixtures modeled on its structure; remove credentials,
  private response bodies, and personal information before committing fixtures.
  Keep original sample evidence private. If the ZIP has expired, record the
  limitation and use a fresh disposable run once implementation is ready.
- Freeze a versioned manifest contract with source origin, job/bundle identity,
  relative results directory, collection time, run/attempt correlation, and
  available carried-over evidence provenance.

Exit condition: input shape and replay limitations are documented; synthetic
fixtures cover the real runner layout without depending on a live CI URL.

### 2. Add schema and shared contracts

Proposed entities (names can follow repository conventions during implementation):

| Entity | Responsibility |
| --- | --- |
| Execution attempt | Execution FK, attempt token/sequence, dispatch state, GitHub run/attempt, immutable workflow context |
| Report source | Execution/attempt FKs, digest/revision, private owned ZIP key, bounded entry inventory, manifest version, diagnostics |
| Report generation/job | Source/version, lifecycle, claim token/lease, attempts, next retry, progress counters, safe failure code, timestamps |
| Report scenario attempt | Generation, bundle/path identity, original UUID/history identity, outcome/timing, indexed safe summary, normalized detail, optional matching result |
| Report attachment | Generation/source/bundle, exact entry path, owner scenario/step/fixture, MIME/size, owned asset key, availability |
| Report object cleanup task | Owned object keys and durable retry state surviving run deletion |

Use current/previous published-generation pointers on an execution report slot
or equivalent relation. Add unique constraints for source acceptance and job
delivery, FKs/cascades, and indexes for outcome, suite/tag filters, safe text
search, stable sorting, and pagination. Register migrations in
`backend/src/database/database.config.ts`; cover fresh and upgrade paths.

Add `shared/src/test-run-reports.ts` exports for lifecycle/reason codes,
overview, safe parameters, scenario summaries/details, mappings, fixtures,
attachment descriptors, filters, pagination, and regeneration requests.
Browser DTOs never expose object keys, raw ZIP links, or protected values.

Exit condition: database identities and API types can express every required
state without embedding a report into mutable test-case records.

### 3. Fix runner provenance and callback routing

In `qa-qax-runner-scripts`:

- Update `run.sh`, `container_env_util.py`, `write_ci_dotenv.py`, and orchestration
  as needed to carry GitHub run ID/attempt, repo, branch, SHA, and Testsaurus
  execution-attempt correlation. Update `patch_github_workflow.py` and the
  consuming `qa-cs---py` workflow for the new optional inputs/env values.
- Preserve canonical raw Allure directories under a new manifest-addressed
  location such as `nv_reports/testsaurus/bundles/<job-id>/allure_results/`.
  Build it from per-job inputs before flattening. Keep existing aggregate
  JUnit and Allure CLI output compatible. Testsaurus prefers the manifest
  location and does not count the legacy duplicate copy again.
- Preserve result, container, child, and attachment references within each
  bundle. If changing the legacy flat merge, rewrite all affected references
  together; renaming files alone is insufficient.
- Record restored evidence as carried over, with its origin when known. Do not
  stamp old evidence with the new attempt's timestamps. Unknown historical
  provenance remains explicitly unknown.
- Produce a stable delivery key from execution attempt, GitHub run/attempt,
  and source content digest. Retry one upload/callback with the same key.
  Optionally publish an immutable attempt/digest ZIP key while continuing to
  support the current producer key; Testsaurus still retains its own copy.
- Ensure final upload/ingestion executes after test failure, and report
  transport failure is visible separately from pytest's exit status.

In common-base:

- Preserve the existing JUnit `@REF#IDX` contract. Add an explicit Allure
  Testsaurus ref label using the same resolver so outline rows and duplicate
  titles can be matched reliably. Use an application-specific label rather
  than overwriting Allure's own `testCaseId`.
- Register metadata at the result lifecycle point verified to affect the
  emitted result under pytest-bdd/xdist; add coverage for row identity and
  retries. Keep UUID/history identity and parameter metadata intact.
- Carry execution-attempt identity through incremental status updates when
  they apply to automated runs, or gate those updates off for such runs and
  use final ingestion. They must not write a late result into the current build.
  Preserve manual-run integration behavior and document any package version
  needed by consumers.

In Testsaurus:

- Extend ingest DTOs with execution/attempt correlation and GitHub attempt.
  Resolve project -> run -> execution -> attempt and validate all relationships
  before any writes. Bind callbacks to the dispatched attempt, including when
  GitHub correlation has not finished yet. Reject stale/conflicting identities.
- A supplied unknown GitHub run ID must not silently fall back to current.
  Legacy callbacks without correlation may keep existing Results compatibility
  only under a documented unambiguous route; do not claim a reliable historical
  report binding. Return a useful diagnostic for ambiguous legacy inputs.
- Scope idempotency lookup to the authorized run and attempt; reject reuse of
  a key for different content/ownership. Digest checks also suppress duplicate
  report work from old producers that generate new UUID delivery keys.
- Reserve and persist the new attempt before dispatch can produce callbacks.
  Handle dispatch failure explicitly; never reuse an old attempt token. Avoid
  holding database locks across GitHub calls.

Exit condition: delayed callbacks, GitHub reruns, and multi-job collisions cannot
silently change which build or asset the report represents.

### 4. Retain inputs and enqueue atomically

- Introduce a report ingestion service called from both ZIP transports. Perform
  bounded ZIP validation and entry inventory, retain immutable bytes, then
  associate the source with the resolved attempt.
- Refactor result finalization, ingest idempotency recording, source binding,
  and report-job insertion to share a database transaction/EntityManager and
  appropriate execution locks. Commit before notifications/external checks.
  Track legacy attachment enrichment completion separately so a partial retry
  can finish it without reapplying accepted results.
- If initial retention fails, return a retriable error before accepting/writing
  that input. After acceptance, worker failure cannot erase Results. Storage
  uploads preceding a failed database transaction become owned orphans for
  cleanup; retry can reuse the content-addressed bytes.
- Duplicate accepted callbacks resolve the original acceptance, including
  pending jobs; they do not return early before necessary source work exists.
- JUnit-only/manual/legacy runs get explicit unavailable reason codes. Do not
  synthesize a report from current case content or flattened item evidence.

Exit condition: after an accepted Allure ingest, restarting the backend loses
neither its source nor its queued work.

### 5. Normalize, generate, and recover

- Add a dedicated `backend/src/test-run-reports/` module for source handling,
  parser, repository, worker, APIs, and cleanup. Avoid expanding the large
  `test-runs.service.ts` with explorer/generation logic.
- Parse original identifiers, labels, display parameters, nested step trees,
  timing, failure details, and fixture relationships. Containers link to result
  UUIDs inside the correct bundle. Preserve optional data as absent when absent.
- Match refs against the selected execution's immutable items, then use
  conservative unique fallbacks. Store `matched`, `unmatched`, or `ambiguous`
  with safe diagnostics; preserve scenarios in all three states.
- Resolve attachments relative to their result/container bundle and inventory.
  Normalize separators, reject traversal/absolute paths and duplicate-entry
  ambiguity, and never use a global basename fallback.
- Build records/assets in an unpublished generation. Recheck the current
  attempt, revision, parser version, and worker claim token before atomically
  publishing. Lost leases and older workers cannot publish.
- Implement lease expiry/reclaim, heartbeat, bounded retries, terminal failure
  reasons, and an authorized regeneration request. Treat progress as known
  counters, not invented percentages.
- On same-build rerun, invalidate current evidence immediately and expose any
  retained prior generation only as **previous evidence**. Waiting for new
  source is distinct from active processing; workers cannot run without a
  retained source. Historical builds are independent.
- On deletion/archival, invalidate publication under the same ownership lock
  and enqueue owned-object deletion durably before cascading rows. A cleanup
  worker must survive deletion of those rows. Expired leases/orphan sweeps
  handle assets uploaded during deletion races. Never delete the runner's
  external MinIO source key as if it were Testsaurus-owned.

Exit condition: restart, duplicate delivery, concurrency, same-build rerun, and
deletion races are covered by persisted identities and conditional publication.

### 6. Add authorized, bounded APIs

Use a project/run-scoped route family, for example:

| Method and path under `/api/v1/projects/:projectId/test-runs/:runId` | Contract |
| --- | --- |
| `GET /reports?build=N` | Resolve executionIndex, status/reasons, source/generation identity, execution context, summary and bounded facets |
| `GET /reports/scenarios?build=N&generation=G&...` | Safe search, outcome/suite/tag filters, stable sort, page/limit, filtered/total counts |
| `GET /reports/scenarios/:scenarioId?build=N&generation=G` | Scenario, attempts, matching state, step tree, fixtures and attachments |
| `GET /reports/attachments/:attachmentId?build=N&generation=G` | Authorized safe preview/download within that generation |
| `POST /reports/regenerate` | Write-authorized request bound to build, attempt and source revision |

Require `READ_TEST_RUNS` on all reads, including every attachment; require
`WRITE_TEST_RUNS` on regeneration. Validate the whole ownership chain in the
service even when a guard resolves project access. Cover bearer JWTs and
project-restricted API keys. Use the existing `{ data, meta }` envelope.

Pin list/detail requests to a generation so publication during exploration
cannot mix two datasets. Return an explicit stale/superseded result when
necessary. Default page size 50, cap 100; use deterministic ID tie-breakers and
bounded facet loading. Keep search indexes restricted to browser-safe data.

For omitted `build`, return the resolved number and canonicalize the page URL.
Reject malformed numbers and nonexistent builds; never substitute another.

Security requirements are implementation criteria:

- Enforce compressed/uncompressed ZIP, entry count, JSON/file size, nesting,
  and per-asset bounds before large allocations; use bounded extraction rather
  than trusting MIME metadata or ZIP advertised sizes alone.
- Remove hidden parameters and redact masked values on the server before
  serialization/indexing, recursively for scenarios, steps, and fixtures.
  Browser-side hiding is insufficient. Raw evidence has no normal report
  download route; any operational access remains privileged.
- Render descriptions as text or sanitized Markdown; display HTML-only
  descriptions as safe text. Allow only safe link protocols.
- Permit verified raster previews and escaped bounded text/JSON views. Force
  active documents/unsupported types to download with safe disposition,
  `nosniff`, and restrictive headers; do not iframe CI-generated HTML/SVG.
- Keep raw diagnostics/keys in restricted server logs; return stable safe
  codes/messages. Scope caches by authorization and source generation.

### 7. Build the native page and navigation

- Add the `reports/page.tsx` route and focused report components under
  `frontend/src/components/test-runs/reports/`, with typed helpers in
  `frontend/src/lib/api/test-runs.ts` and shared type exports.
- Use `DESIGN.md`, existing CSS variables and UI primitives, `max-w-6xl`,
  weights up to 600, accessible controls, and responsive stacked panels.
  Keep `useSearchParams` consumers within the required Suspense boundary.
- Add Reports to `TestRunPageTabs`. Retain `build` between Results and Reports;
  avoid leaking report-specific search/filter/page/scenario values into Results
  or Review. Preserve existing Settings navigation behavior.
- Reuse/extract execution resolution and build controls from Results. Validate
  explicit build URLs consistently and canonicalize omitted builds with
  `router.replace` after resolving current, without overwriting explicit URLs.
- Show execution snapshot workflow/branch/commit, timing and build identity.
  Overview links apply outcome filters; explorer displays suite hierarchy,
  text search, outcome/tag filters, sorting, clear filters, and filtered totals.
- Persist `build`, `scenario`, `q`, repeated outcome/tag filters, suite, sort,
  and page in the URL. Build changes clear incompatible selection/page state;
  changing a filter resets pagination. Back/forward restores exploration.
- Use a master/detail layout with nested expandable steps, attempts, fixtures,
  failure message/trace, parameters/labels, and attachment preview/download.
  Show reliable source-case links and explicit missing evidence states.
- Poll only while waiting/queued/processing, with backoff and cancellation on
  navigation. Key requests by run/build/generation and discard stale responses.
  Render generating, failed/retry, empty, missing-Allure, legacy unavailable,
  and previous-evidence states independently of test pass/fail.

Exit condition: shared links and refresh stay on the chosen build/scenario,
including after a newer execution arrives.

## Validation plan

These checks are planned for implementation; none were run for this document.

| Layer | Required coverage |
| --- | --- |
| Parser | Five outcomes; labels; nested steps/fixtures; missing fields/files; malformed JSON; duplicate titles and UUID conflicts; outline rows; reliable/unreliable retry grouping; masked/hidden parameters |
| Producer | Per-job raw bundle preservation; collision references; carried-over evidence; stable callback retries; run ID vs executionIndex; GitHub attempt/env propagation; common-base row labels |
| Ingestion | Both ZIP transports; current JUnit compatibility; retention failure before acceptance; duplicate callbacks; same key with different content/run; source+job commit recovery; historical routing and stale callbacks |
| Worker | Concurrent claim; lease loss; restart while processing; bounded retry; atomic publication; newer-source supersession; rerun before ingest; deletion during parse/upload/publication; cleanup retry |
| API/security | Project/run/execution mismatch; direct attachment access; restricted/revoked API keys; regeneration write scope; pagination limits; safe text indexes; traversal, duplicate paths, archive bombs, oversized trees and active documents |
| UI | Build 3 deep link; omitted/invalid build; current build arriving later; filter/scenario URL restore and back/forward; stale responses; attachments; retry/empty/unavailable states; keyboard and mobile layouts |
| End to end | Replay sanitized aggregate fixtures via multipart and storage-key paths; stop/restart worker; verify complete report and correct assets; compare expected final totals with raw attempt totals |

For run 142, compare the replayed source's final scenario outcomes with the
verified generated-report baseline (66 total: 64 passed, 1 failed, 1 broken),
and explain how that corresponds to Results' 64 passed / 2 failed summary.
Inspect raw-source retries/mapping before asserting lossless equivalence.
Record any justified difference rather than forcing Allure totals to match
mutable Results summaries. Use build 3 for URL isolation if its source survives;
otherwise cover it with synthetic history and show unavailable evidence honestly.
Use disposable copies for rerun/deletion experiments.

Run focused repository tests/typechecks for changed modules, producer tests,
PostgreSQL persistence/race coverage, frontend build, then the relevant E2E
flows. Resolve failures before widening the checks. Update the knowledge graph
with `graphify update .` after implementation changes.

## Integration update — 2026-10-28

The native GitHub failed-job retry work now on `dev` supersedes the original
full-redispatch assumptions in this plan. `reportAttemptId` is a backend dispatch
fence rotated for a new full dispatch; it remains stable across native GitHub
retries because GitHub reuses frozen job-plan environment variables. Each native
attempt has a distinct `(executionId, reportAttemptId, githubRunAttempt)` identity,
and each retained source adds its byte digest. Report source and generation
pointers plus worker leases fence publication independently of the producer token.
The external callback still accepts `executionAttemptId` as the legacy name for
that dispatch token, and the ingest table stores it as `reportAttemptId` so the
retired dev build-attempt FK cannot erase report correlation.

Reserve the native retry and invalidate the report transactionally **before**
calling GitHub. A rejected request restores the prior report or queues a fresh
worker lease for previously pending evidence; it does not revive superseded
workers or erase accepted Results. A callback completing during the external
request remains current. Results remain cumulative, with attempt/digest checks,
drift diagnostics and ingest-owned attachment replacement from `dev`.

Preflight both ZIP transports against run/execution ownership and provenance
before retaining bytes, then revalidate under the acceptance lock. The registered
migration is now `CreateNativeAllureReports1793300000000`; both a fresh migration
chain and a database recording the original feature migration are covered in
`test-run-reports.ingest.postgres.spec.ts`. The original migration is a fixture,
not a registered migration. See `docs/backend/modules/test-run-reports.md` for the
current contract and verification commands.

## Rollout and implementation checkpoints

1. Merge additive backend schema, source retention, worker and APIs with the UI
   gated until ready. Existing producers remain accepted under explicit legacy
   routing limits.
2. Release common-base metadata/routing support and update the consumer package
   version where needed. Update workflow optional inputs **before** Testsaurus
   starts sending new dispatch inputs, since undeclared inputs cause GitHub 422.
3. Release runner manifest/callback support; verify the exact checked-out runner
   and installed common-base version in one disposable CI run.
4. Enable Reports and run the full integration matrix. Backfill run 142 only
   through a write-authorized report-source import bound to the verified build
   and original CI identity; do not reapply its Results or silently use the
   current execution. An operator command can serve this one-time import without
   adding a public artifact-picker feature.
5. Regenerate older builds only from verified retained sources. Explain
   unavailable evidence when only generated HTML or partial item attachments
   remain. Document storage retention, worker retry/lease settings, and parser
   version regeneration procedures.

Implementation checkpoints should be reviewable commits within the one feature:
schema/contracts; producer contract/routing; retention and enqueue; parser and
worker; APIs/access; explorer/navigation; lifecycle/integration coverage/docs.
The API contracts permit frontend work in parallel once schema and state
semantics are fixed, while publication correctness remains a prerequisite for
enabling the feature.

## Remaining evidence to collect during implementation

- Does `run-plan/39196888994/nv_reports.zip` still exist, and does it contain
  complete raw results, fixture containers, and referenced attachments? The
  generated GitHub report and its embedded scenario/attachment data are now
  verified available; original raw ZIP availability remains unverified.
- Which runner commit and common-base package version actually produced that
  historical ZIP, and what retry/carry-over behavior appears in it?
- Does build 3 still have independently verifiable source evidence?

These are sample/backfill constraints. The manifest, routing, fixtures, and
worker design can proceed without claiming those historical sources exist.
