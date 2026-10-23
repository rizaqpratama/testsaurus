# Native test run reports

Native reports live at `/projects/:projectId/test-runs/:runId/reports?build=N`.
`N` is the execution's `executionIndex`, not its database ID or GitHub run ID.
Results, Review, Reports and Settings share the run navigation. Reports retain
the selected build, scenario, filters, sorting and pagination in the URL.

## Ingestion and background generation

Both existing ZIP transports retain an immutable source before accepting the
report input. Result writes, ingest identity, source association and report job
creation commit together. Legacy Results attachment enrichment is idempotent
and records its completion separately. Generation failure does not erase
accepted Results.

The producer callback accepts `executionAttemptId`, `githubRunId`,
`githubRunAttempt` and an optional lowercase SHA-256 `sourceDigest`. The digest
must match the retained ZIP. Correlated callbacks cannot silently fall back to
another build. Dispatch and rerun inject
`NV_QA_TESTSAURUS_EXECUTION_ATTEMPT_ID` into the existing job-plan YAML; no new
GitHub workflow input is required. The upgraded runner must export that plan
environment entry before its final callback.

Legacy ZIP callbacks without `executionAttemptId` or `githubRunId` can still
finalize Results for older plans. Their source is not published as a native
report: Reports shows `uncorrelated_evidence`, retaining a published older
generation only as previous evidence. New token-bearing plans require
correlation. After observing a GitHub rerun (`githubRunAttempt` greater than 1),
callbacks must include the attempt number; older or unspecified attempts are
rejected. A newly accepted GitHub attempt clears prior item evidence before
applying its results, including when its callback arrives during dispatch.
A correlated retry of identical bytes can recover an `uncorrelated_evidence`
slot. It cannot replace an already-bound source revision.

Idempotency keys cannot be reused for different bytes or to turn a JSON/JUnit
delivery into a ZIP delivery. Send a new content-based key for a different
payload. Repeating the same accepted ZIP does not replace a newer source.

The upgraded runner retains per-job raw inputs under
`nv_reports/testsaurus/bundles/<job-id>/allure_results/`. Its
`nv_reports/testsaurus/manifest.json` declares version 1 and bundle IDs with
ZIP-root-relative `resultsDir` paths. The native parser prefers these bundles
over the legacy flat duplicate. Existing Allure CLI and JUnit outputs remain.
Bundles marked `carried_over_or_mixed` produce a readable report/scenario note
that evidence may include earlier attempts whose origin is unavailable. Their
original scenario timestamps remain intact.

The report worker claims PostgreSQL jobs using leases, heartbeats and
`SKIP LOCKED`; it resumes expired claims after restart and retries failures with
bounded backoff. Publication checks attempt, source, generation and lease
ownership before switching the published pointer. Scenario and attachment IDs
remain stable when regenerating the same source. Pending generations cannot be
read as published reports. Run deletion/archival queues owned-object cleanup in
the deletion transaction; the cleanup queue survives cascades.

Worker concurrency defaults to 1 and is bounded to 1–4 through
`TEST_RUN_REPORT_WORKER_CONCURRENCY`. Polling, lease expiry, heartbeat and retry
constants are in `test-run-reports.worker.ts`. Parser version is maintained in
`test-run-reports.service.ts`; increment it when a deployed parser change
requires regenerating retained evidence.

## Outcome and evidence semantics

Reports preserve Passed, Failed, Broken, Skipped and Unknown. Existing Results
maps Broken to failed and Unknown to error. The overview counts final scenario
groups and separately counts raw attempts; outline parents are not executions.
Retry grouping requires reliable original identity and parameter consistency.
Missing or ambiguous mappings remain visible without arbitrary source-case
links. Grouping uses suite labels, falling back to feature labels for pytest-bdd.

The source freezes execution context and mapping candidates. Later test-case or
next-execution edits do not rewrite ready reports. A same-build rerun rotates
the attempt and labels retained older generations as previous evidence.

Raw source ZIPs are private. Read APIs require `READ_TEST_RUNS`; regeneration
requires `WRITE_TEST_RUNS`. Every service verifies project/run/execution and
generation ownership, including attachment reads. Hidden parameters are omitted
and masked values are redacted before browser serialization and search indexing.
Descriptions are safe text; links use permitted protocols. Attachment previews
allow verified raster files or bounded escaped text, while active documents
download with restrictive response headers.

ZIP intake and parsing are bounded: 100 MiB compressed, 512 MiB expanded, 10,000
entries, 4 MiB per JSON record and 32 MiB per asset. Unsafe or duplicate paths
are rejected. Missing optional evidence remains unavailable with diagnostics.
Scenario lists use server pagination (default 50, maximum 100).
Legacy result/enrichment reads also limit actual streamed decompression, rather
than relying only on ZIP directory sizes. Legacy XML entries have a 32 MiB cap.
Workflow links accept HTTPS GitHub Actions run URLs without userinfo.

## API

All routes below use the existing `/api/v1` prefix and response envelope.
The base path is `/projects/:projectId/test-runs/:runId/reports`.

| Method | Suffix | Purpose |
| --- | --- | --- |
| GET | `?build=N` | Status, overview, available facets and resolved build |
| GET | `/scenarios?build=N&generation=G` | Paginated search/filter/sort |
| GET | `/scenarios/:id?build=N&generation=G` | Steps, attempts, fixtures, parameters, labels and attachments |
| GET | `/attachments/:id?build=N&generation=G` | Authorized preview/download |
| POST | `/regenerate` | Queue regeneration with `{ build, generation? }` |

List filters are `q`, repeated `outcome`, `suite`, repeated `tags`, `sort`
(`name`, `outcome`, `duration`), `page` and `limit`. A missing build resolves to
current and the frontend canonicalizes its URL. Invalid/missing explicit builds
produce errors. Unknown, superseded or unpublished generation reads return a
conflict rather than another build's data.

## PostgreSQL persistence tests

The PostgreSQL persistence suite is skipped during the default backend test run.
Opt in with the local backend environment:

```bash
REPORT_POSTGRES_TEST=1 npm run test --workspace=backend -- src/test-run-reports/test-run-reports.persistence.postgres.spec.ts
```

Alternatively, provide a dedicated connection URL:

```bash
REPORT_TEST_DATABASE_URL='postgresql://user:password@127.0.0.1:5432/testdb' npm run test --workspace=backend -- src/test-run-reports/test-run-reports.persistence.postgres.spec.ts
```

The URL takes precedence over local `DB_*` settings. The suite creates and
drops one uniquely named schema and requires schema creation privileges; it
does not change application tables. The local backend `.env` is read only when
`REPORT_POSTGRES_TEST=1` is explicitly set without a URL.

## Historical report import

Run from `backend/` using the normal environment and typechecking ts-node:

```bash
npx ts-node scripts/import-test-run-report.ts \
  --project 1 --run 142 --build 4 --github-run 39196888994 \
  --file /private/path/nv_reports.zip
```

The operator command verifies project/run/build and stored GitHub run identity
before queuing a source. It does not call Results ingestion or change execution
outcomes. Add `--generated-html` for an Allure 2 single-file HTML report. This
adapter reads embedded data without executing report scripts and marks it as
transformed evidence. Original UUIDs and fixture relationships cannot be
recovered reliably; imported parameters are omitted because their original
masked/hidden modes are unavailable. Raw ZIPs remain the normal CI contract.

Run 142/build 4 was backfilled locally from the GitHub artifact's embedded data:
66 scenarios, 64 passed, 1 failed, 1 broken and 787 attachment files. The original
MinIO raw ZIP was not verified available. Generated HTML is useful historical
evidence but does not establish raw fixture/container coverage.

## Migration and producer rollout

`CreateNativeAllureReports1791800000000` adds report tables and execution/ingest
fences. Run it using a database owner/migration role. A runtime role with DML
grants on restored tables may still lack permission to alter them; PostgreSQL
reports `must be owner of table test_run_executions`. Apply the migration with
the existing owner and grant runtime DML on the new report tables. Do not solve
this by granting the application superuser privileges.

The runner changes are on `feat/allure-reporter` in the dedicated sibling
worktree `qa-qax-runner-scripts-allure-reporter`, based on the runner's
`draft/186-ingest-parity` checkpoint. Existing deterministic callbacks are
retained alongside the canonical bundles and plan-token export.

The current common-base working copy is version 0.3.49 on
`feat/junit-tcrefid-attribute`. It already contains canonical `testsaurus.ref`
labels and the automated incremental-sync guard. Its intervening release
history supersedes the earlier planned 0.3.47 bump; do not restore that old
version. The consuming `qa-cs---py` lockfile still uses 0.3.46. Producer rollout
and the consumer dependency update remain necessary. Deploy backend
compatibility first, then deploy the runner and a common-base release containing
these changes before validating a fresh full CI run.
