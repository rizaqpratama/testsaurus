# Test Runs Module

**Path**: `backend/src/test-runs/`  
**Controller**: `TestRunsController`  
**Service**: `TestRunsService`  
**Entities**: `TestRun`, `TestRunExecution`, `TestRunAutomationConfig`, `TestRunConfiguredTestCase`, `TestRunItem`, `TestRunArtifact`, `TestRunAttempt`

---

## Entity Schema

```ts
@Entity('test_runs')
class TestRun {
  id: number
  name: string
  description: string | null
  status: 'not_started' | 'in_progress' | 'completed'  // default: not_started
  projectId: number
  items: TestRunItem[]
  createdAt: Date
  updatedAt: Date

  // Suite linkage (automated/GitHub-triggered runs)
  testSuiteId: number | null
  testSuiteWorkflowId: number | null
  executionMode: 'manual' | 'automated'   // default: manual
  scope: 'full' | 'subset'               // default: full
  scopeFilter: Record<string, unknown> | null  // e.g. { folderIds: [], tagIds: [] }
  branch: string | null
  commit: string | null

  // GitHub integration
  githubRunId: string | null
  githubWorkflowUrl: string | null
  githubCheckRunId: string | null

  // Callback timing
  callbackReceivedAt: Date | null
  startedAt: Date | null
  finishedAt: Date | null
}

@Entity('test_run_automation_configs')
class TestRunAutomationConfig {
  testRunId: number
  testSuiteWorkflowId: number | null
  branch: string
  commit: string | null
  version: number
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>
}

// The membership used when the next automated execution is created.
@Entity('test_run_configured_test_cases')
class TestRunConfiguredTestCase {
  testRunId: number
  testCaseId: number
}

// Every execution stores an immutable copy of the automation settings it used.
@Entity('test_run_executions')
class TestRunExecution {
  configurationVersion: number | null
  testSuiteWorkflowId: number | null
  workflowName: string | null
  githubRepoOwner: string | null
  githubRepoName: string | null
  githubWorkflowFile: string | null
  branch: string | null
  commit: string | null
}

@Entity('test_run_items')
class TestRunItem {
  id: number
  testRunId: number
  testRun: TestRun
  testRunExecutionId: number
  parentOutlineId: number | null   // null for regular items and structural outline parents
  outlineIdx: number | null        // canonical Examples-row index for outline children
  tcRefId: string | null           // REF for regular items; REF#IDX for outline children; null for parents
  testCaseId: number
  testCase: TestCase
  snapshotTitle: string | null     // resolved child title for outline rows
  snapshotSteps: unknown           // resolved child Gherkin for outline rows
  snapshotBackground: string | null // frozen background; also stored on TestRunSnapshot
  executionStatus: 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other'
  assignedTo: string | null   // free-text name/email of assignee
  notes: string | null
  stepStatuses: StepStatus[] | null   // canonical JSONB array; legacy encoded strings remain readable
  jiraTicketId: string | null
  jiraCommentId: string | null
  jiraPostedAt: Date | null
  artifacts: TestRunArtifact[]
}

// stepStatuses JSON shape
interface StepStatus {
  index: number;        // merged step index (background steps first, then scenario steps)
  status: 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error';
  stepKey?: string;              // normalized name + occurrence
  stepName?: string;
  stepIdentityCount?: number;    // reported count for this normalized name
  message?: string;
  trace?: string;
  allureStatus?: string;
}

@Entity('test_run_artifacts')
class TestRunArtifact {
  id: number
  testRunItemId: number
  originalName: string    // original filename from upload
  storedName: string      // S3 object key (UUID-based)
  mimeType: string
  size: number            // bytes
  stepIndex: number | null  // null = run-level, number = attached to specific step
  stepKey: string | null    // stable reported step identity
  stepIdentityCount: number | null // reported count for duplicate-name matching
}
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/test-runs` | `READ_TEST_RUNS` | List all runs for a project |
| `POST` | `/projects/:projectId/test-runs` | `WRITE_TEST_RUNS` | Create a new run; automated runs may include explicit Scenario Outline row selections |
| `GET` | `/test-runs/:id` | `READ_TEST_RUNS` | Get run with all items, TCs, and artifacts |
| `PATCH` | `/test-runs/:id` | `WRITE_TEST_RUNS` | Update manual run name/description/status; automated status changes are rejected |
| `GET` | `/test-runs/:id/automation-configuration` | `READ_TEST_RUNS` | Read editable settings and configured cases for the next automated execution |
| `GET` | `/test-runs/:id/automation-configuration/branches` | `READ_TEST_RUNS` | List GitHub branch suggestions for a workflow; query: `workflowId` |
| `PATCH` | `/test-runs/:id/automation-configuration` | `WRITE_TEST_RUNS` | Replace next-execution name, description, workflow, branch, commit, and case membership |
| `POST` | `/test-runs/:runId/executions/:executionId/outline-items` | `WRITE_TEST_RUNS` | Include one immutable Scenario Outline Examples row in an untriggered automated execution; body: `{ rowRef: "REF#IDX" }` |
| `DELETE` | `/test-runs/:runId/executions/:executionId/outline-items/:itemId` | `WRITE_TEST_RUNS` | Remove one outline child from an untriggered automated execution; the structural parent remains |
| `POST` | `/test-runs/:id/github/dispatch` | `WRITE_TEST_RUNS` | Dispatch GitHub workflow as a new execution (or fill pristine execution #1) |
| `POST` | `/test-runs/:id/github/rerun` | `WRITE_TEST_RUNS` | Retry only failed/error leaves in the current build; preserve original evidence |
| `GET` | `/test-runs/:id/github/schedule` | `READ_TEST_RUNS` | Read the run's GitHub CI dispatch schedule (404 when none) |
| `PUT` | `/test-runs/:id/github/schedule` | `WRITE_TEST_RUNS` | Create or replace schedule recurrence for an automated run |
| `PATCH` | `/test-runs/:id/github/schedule` | `WRITE_TEST_RUNS` | Update enable/disable or recurrence; re-enabling sets the current user as PAT owner |
| `DELETE` | `/test-runs/:id/github/schedule` | `WRITE_TEST_RUNS` | Remove the run's schedule |
| `POST` | `/test-runs/:id/github/schedule/trigger` | `WRITE_TEST_RUNS` | Run the schedule immediately |
| `GET` | `/test-runs/:id/github/schedule/executions` | `READ_TEST_RUNS` | List recent schedule execution history for the run |
| `GET` | `/projects/:id/google-chat-notifications` | `READ_TEST_RUNS` | Read project webhook config and enabled automated test runs |
| `PUT` | `/projects/:id/google-chat-notifications` | `WRITE_TEST_RUNS` | Save or replace the project Google Chat webhook URL |
| `PUT` | `/projects/:id/google-chat-notifications/test-runs` | `WRITE_TEST_RUNS` | Replace which automated test runs are enabled for notifications |
| `DELETE` | `/projects/:id/google-chat-notifications` | `WRITE_TEST_RUNS` | Clear the project webhook (run opt-in flags remain) |
| `POST` | `/projects/:id/google-chat-notifications/test` | `WRITE_TEST_RUNS` | Send a sample Google Chat card using the project webhook |
| `DELETE` | `/test-runs/:id` | `DELETE_TEST_RUNS` | Delete run + all S3 artifacts; also removes any GitHub CI dispatch schedule for that run |
| `PATCH` | `/test-run-items/:id` | `EXECUTE_TEST_RUNS` | Update item status/notes/stepStatuses |
| `PATCH` | `/test-runs/:runId/executions/:executionId/items/by-tc-ref-id` | `EXECUTE_TEST_RUNS` | API-key live reporting for one selected automated `REF#IDX` child |
| `POST` | `/test-run-items/:id/artifacts` | `EXECUTE_TEST_RUNS` | Upload a file attachment |
| `DELETE` | `/test-run-artifacts/:id` | `EXECUTE_TEST_RUNS` | Delete a file attachment |
| `POST` | `/test-run-items/:id/jira-comment` | `EXECUTE_TEST_RUNS` | Post test result to Jira |
| `POST` | `/runs/ingest` | `EXECUTE_TEST_RUNS` | Finalize automated CI results from a reports zip (`file=@reports.zip` or `qaReportsArtifact`) |

Pipeline live reporting accepts `{ tcRefId: "@REF#IDX", executionStatus,
stepStatuses }`. The optional leading `@` is normalized away, and lookup is
scoped to the explicit run and execution. An absent or deselected row returns
`404`. Only an API-key caller may write automated result fields, and only on a
selected outline child. JWT users retain triage-field editing; automated parent
results remain derived from their children. Automated row membership remains
editable only through the execution-scoped `outline-items` endpoints while the
execution is untriggered, and freezes when dispatch begins.

---

## Service Logic

### `create(projectId, dto): TestRun`

1. Validates `dto.testCaseIds` is non-empty — throws `BadRequestException` otherwise.
2. Fetches all test cases by ID — throws `NotFoundException` for any missing IDs.
3. Creates `TestRun` with `status: 'not_started'`.
4. Expands Scenario Outlines into a structural parent plus executable row children. The legacy
   `outlineExecutionStatuses` JSON column is retired — each Examples row is now its own child item.
   Automated callers may provide `outlineSelections: [{ testCaseId, rowIndexes }]`; omitted outlines
   include every row.
5. Logs a `created` audit event including `testCaseIds`.

### Scenario Outline item hierarchy

A Scenario Outline expands into:

- **Structural parent** — `parentOutlineId = null`, `tcRefId = null`, holds the source outline
  snapshot. Not executable; status is derived from its children.
- **Executable child** — one per selected Examples row: `parentOutlineId` points at the parent,
  `outlineIdx` is the canonical row index, `tcRefId` is `REF#IDX`, and `snapshotTitle` /
  `snapshotSteps` hold the resolved child snapshot (a regular `Scenario`, no Examples block).

A regular (non-outline) test case is a single executable item with `tcRefId = REF`.
`tcRefId` is unique within a test-run execution and is derived from the immutable snapshot ref id.

### `findOne(id): TestRun`

Returns a deeply-loaded run with:
- `items → testCase → folder → parent → parent.parent`
- `items → artifacts`

This 4-level folder ancestor chain is needed by `TestRunDetail` to display inherited Background steps.

### Automated-run configuration and execution history

An automated test run has two distinct layers:

- `TestRunAutomationConfig` plus `TestRunConfiguredTestCase` is the editable source for the **next new execution**.
- `TestRunExecution` and its items are the historical record of a particular dispatch.

The run type and test suite are immutable. A configuration update can change the run name,
description, workflow, branch/tag, optional commit, selected test cases, and explicit outline row
membership for the next dispatch through the same `outlineSelections` shape. These selections live
on `TestRunAutomationConfig`, so editing them never rewrites the current or historical execution. The update uses
`expectedVersion` optimistic locking; a stale editor receives `409 Conflict` and must reload.

When the current execution is still a pristine, undispatched draft, its rows are synchronized to the
new configuration so the detail screen does not show a misleading empty build. Once an execution has
been triggered, its workflow/repository/branch/commit and case membership are never rewritten.
Triggering a new build snapshots the current configuration into the new execution. Failed-only reruns are restricted to the current build and derive a subset from its frozen job plan and pinned source revision. Each attempt keeps immutable results and artifacts; historical builds cannot be rerun.

An automated execution draft initially contains every valid Examples row as a child item. Its child
items are the execution membership: removing a child deselects that row, and adding the same
`REF#IDX` is idempotent. Parent items remain when empty and contribute zero to summaries. Dispatch
resolves a `REF#IDX` token for every selected Examples row, including when every row is selected.
A plain scenario stays bare `REF`. Dispatch then freezes the execution membership before calling GitHub.

Project backups include the next-execution configuration and the current execution snapshot. During
restore, workflow identity is matched to the target project's default suite by workflow file, then by
name. If it cannot be matched, the run is restored as manual and a warning is returned rather than
creating an automated run that cannot dispatch.

### `ingestGithubResults` / zip ingest

`POST /runs/ingest` accepts JSON results, a reports zip via multipart `file=@reports.zip`, or a
`qaReportsArtifact` storage key. Final callbacks should set `workflowOutcome` to `success` or
`failure`. A failed workflow may send `results: []` or an empty reports zip. Empty results without
`workflowOutcome: "failure"` are rejected. Optional Allure `*-result.json` files are attached to
matched items.

Explicit `tcRefId` values are authoritative (the optional leading `@` is stripped).
Malformed, foreign, duplicated, or ambiguous explicit refs never fall through to a case ID or title.
Only legacy results without a ref may use a unique case ID, followed by an exact trimmed,
case-insensitive title match.

A single indexed result may be attributed to a unique plain item in the same ref family when
there are no selected child items. This records contract drift. An exact plain result wins over
that fallback regardless of report order; the competing row remains unattributed. Multiple equally
strong claims never overwrite an item. Duplicate refs and unresolved drift keep the execution and
GitHub check failed even when all ambiguous results passed.

With `workflowOutcome`, an unmatched selected item remains `not_executed`, including an outline row.
Explicit JUnit skips stay `skipped`. A workflow failure marks the execution failed even when all
reported cases passed or no cases ran. A success outcome with missing selected cases also fails the
execution. Failed-case counts continue to reflect test results only. Legacy callbacks without
`workflowOutcome` retain the synthetic skip behavior. Structural outline parents derive their
status from their children and are excluded from counts.

Each execution saves `ingestDiagnostics` (nullable JSONB) with its outcome, so polling cannot
finish before the warning is available while attachments upload. Each completed ingest also stores
`diagnostics` (nullable JSONB) containing `driftedRefs` and
`unattributedResults` with ref, title, actual status and reason. Run detail, execution detail and
execution history expose the latest ingest diagnostics for that execution as `ingestDiagnostics`.
A later corrected report replaces the displayed warnings; historical executions retain their own
warnings. The results page, GitHub summary and optional notification show drift separately from
selected-item counts. Unattributed failures/errors affect the conclusion without being counted as
failed selected items.

See [github-workflow.md](../../ci/github-workflow.md) for the full positional-row CI contract, `_idx` retirement
guidance, and the reference workflow example.

### `updateItem(id, dto): TestRunItem`

Updates `executionStatus`, `assignedTo`, `notes`, and/or `stepStatuses`. Diffs before/after and logs the audit event only if something changed.

> **Note**: `executionStatus` can be auto-derived on the frontend based on `stepStatuses`, but the backend persists whatever value is sent.

### `uploadArtifact(itemId, file, key, stepIndex?): TestRunArtifact`

1. Verifies the `TestRunItem` exists.
2. Uploads the file buffer to S3 using `StorageService.upload(buffer, key, mimeType)`.
3. Persists a `TestRunArtifact` record with `stepIndex` (null = run-level attachment).

### `deleteArtifact(id): void`

1. Finds the artifact by ID.
2. Deletes the file from S3 via `StorageService.delete(storedName)`.
3. Removes the database record.

### `remove(id): void`

Removes any GitHub CI dispatch schedule tied to the run, then iterates all items and their artifacts, calling `StorageService.delete()` on each S3 object before removing the run from the database.

### Scheduled GitHub CI dispatch

Each automated test run may have at most one schedule row (`jobType: github-test-run-dispatch`) managed through `/test-runs/:id/github/schedule`. The domain service compiles friendly recurrence (daily / weekly / specific weekdays + time + timezone) into a cron expression and stores `{ projectId, testRunId, actorUserId, recurrence }` on the schedule payload.

At fire time the executor skips when any execution on that run is `pending`, `running`, or `ingesting`; otherwise it calls `dispatchToGithub` with trigger `scheduled` and the schedule owner's PAT. Failed ticks (for example missing PAT) remain enabled and retry on the next cron tick.

### `postJiraComment(itemId, dto, actorId): TestRunItem`

1. Loads the actor's Jira credentials (`jiraToken`, `jiraBaseUrl`) from the database.
2. Uploads any artifacts attached to the item to the Jira ticket.
3. Builds a comment body — ADF format for Jira Cloud (`.atlassian.net`), plain text for Server.
4. Posts the comment via `JiraService.postComment()`.
5. Stores `jiraTicketId`, `jiraCommentId`, `jiraPostedAt` on the item.

---

## File Storage

Artifacts are stored in S3 with a UUID-based key (set by the controller, prefixed `artifacts/`). The original filename is preserved in the `originalName` column for display.

`GET /uploads/:key` streams them back, and requires `READ_TEST_RUNS` on the owning project — resolved from the key itself via `TestRunArtifact.storedName`, so a key with no artifact behind it is refused. Browsers cannot attach a bearer token to an `<img src>`, so the frontend fetches through its own same-origin route at `/api/artifacts/:key` (issue #96).

---

## stepStatuses JSON

Step indices are **merged** — background steps come first, then scenario steps. For Scenario Outline
test cases, each Examples row is a separate child `TestRunItem` with its own `stepStatuses`. The
frontend `TestRunDetail` component renders parent and child items accordingly.

New writes persist JSONB arrays. The shared reader also accepts historical JSON-encoded strings;
malformed or non-array values produce no reported step outcomes. The normalization migration
supports both the legacy `text` column and the `jsonb` column used by fresh installations. It
converts legacy text to JSONB strings before decoding arrays, so malformed values do not prevent
startup or lose their contents. It preserves undecodable and non-array values and emits PostgreSQL
warnings with the affected item IDs. Array entries and failure details are not repaired or discarded.
Its downgrade restores a `text` column for the older entity and frontend, including arrays written
after the migration. This preserves content rather than each row's original JSONB representation.

The migration retains its existing name so deployments where it failed can retry it during startup.
Deployments where it already completed on a JSONB column do not need to rerun it. PostgreSQL
integration checks cover both initial column types, invalid evidence, repeated execution, and
legacy writes after downgrade. A manual text-to-JSONB conversion can unblock startup when every
stored value is valid JSON; the migration performs the conversion without that assumption.

`snapshotBackground` is nullable on both `test_run_snapshots` and `test_run_items`. Historical
backgrounds are not backfilled from current test cases because those may have changed since the
execution. When no frozen evidence exists, background outcomes remain unreported.

Migration integration checks use a dedicated connection with a restricted `pg_temp` search path
and transaction-scoped temporary tables. They do not run application startup migrations. Run them
against a local PostgreSQL server with:

```bash
MIGRATION_TEST_DATABASE_URL='<local PostgreSQL URL>' npm run test:backend -- src/database/migrations/test-run-migrations.postgres.spec.ts
```

Without this explicit URL, the PostgreSQL integration suite is skipped.

---

## Execution layout (automated runs)

Each automated test run stores a run-scoped execution layout on
`test_run_automation_configs.executionLayout`. Dispatch compiles that layout into job-plan YAML
(`testsaurusJobConfig` / `testsaurusJobConfigKey`) plus `testsaurusTestCases`. Re-dispatches reuse
the snapshotted YAML on `test_run_executions`. See [GitHub workflow integration](../../ci/github-workflow.md).


## Test Runs Measurement

Automated run details expose a star toggle with an **Is measured** label. The run
list also offers star toggles, with filled stars for measured runs and outlined
stars for unmeasured runs. Edits require `WRITE_TEST_RUNS`; readers see disabled
controls. Membership is stored in the existing
`project_dashboard_automation_test_runs` selection, shared with project settings
(**Test Runs Measurement**, still at `/settings/automation-reporting`). It belongs
to the run and is independent of the build selected in the results view.

- `GET /projects/:projectId/dashboard-automation-test-runs` reads the selection with `READ_TEST_RUNS`.
- `PATCH /projects/:projectId/dashboard-automation-test-runs` accepts
  `{ addTestRunIds: number[], removeTestRunIds: number[] }` with `WRITE_TEST_RUNS`.
  Both arrays are required, contain unique positive integers, and have at most 50
  entries. A run cannot occur in both arrays. Only automated runs in the requested
  project are accepted, including for removals.
- The existing `PUT` replacement endpoint remains compatible. Both write paths
  lock the project row inside a transaction before reading or changing membership,
  enforcing the 50-run cap even for concurrent first-time selections. The current
  UI uses PATCH deltas so unrelated concurrent membership edits are preserved.
- Changed selections record the existing audit event and update reporting freshness.
  Repeated writes with no membership change do neither. Saving does not calculate
  a new report: dashboard calculations run daily at **00:10 UTC**.

For focused PostgreSQL write/concurrency coverage, start a disposable database
named `measurement_test` on `127.0.0.1:35440` with user `postgres` and password
`measurement_test`, then run:

```bash
MEASUREMENT_TEST_POSTGRES=1 npm run test --workspace=backend -- src/automation-reporting/measurement.persistence.spec.ts
```

This fixture truncates its own tables; use only a disposable test database.

## Shareable job settings

Run settings list saved jobs directly. Each job opens at
`/projects/:projectId/test-runs/:runId/settings/jobs/:jobId`, using the persisted
`ExecutionLayoutJob.id`. Job pages hide the Results/Settings tabs and provide a
back link plus a job selector for direct navigation between saved jobs. Switching
jobs protects unsaved drafts, and route segments are decoded once so legacy IDs
containing encoded names resolve correctly.
Missing/deleted jobs and project/run mismatches show an explicit unavailable state.

The job page edits name, phase, environment/test-data settings, and scenario
membership together. It uses the shared suite explorer with saved cases and
Scenario Outline rows checked on load. Known case content seeds collapsed-folder
full/partial indicators; filtering does not clear hidden membership. Other jobs'
assignments are labelled, and taking their scenarios requires confirmation.
Unchecking a scenario removes it from next-execution run membership unless another
job still uses it. Other jobs and unrelated run configuration are preserved.

Save uses the existing `PATCH /test-runs/:id/automation-configuration` contract,
including `expectedVersion`. A 409 retains the draft and requires explicitly
reloading the latest settings. Layout validation still enforces required job
environment, nonempty jobs, complete assignment, and no duplicate assignments.
Readers see disabled editing controls. The page verifies project/run ownership,
and existing `READ_TEST_RUNS`/`WRITE_TEST_RUNS` API guards remain authoritative.
Links, app tab/project navigation, browser history and page unload protect unsaved
drafts; Cancel never writes. Saved changes apply only to future new builds, while
historical execution snapshots and reruns retain their original configuration.

The automated results page groups build identity, status, workflow link and actions
in a toolbar below the Results/Settings tabs. Active status labels show waiting,
running or receiving results while polling continues; the workflow link remains
available after completion. Settings shows only the new-build trigger in this
toolbar. Results omit the execution-plan block and redundant executed/integration
summary; job configuration remains in settings.

`PersistExecutionLayoutJobIds1791700000000` backfills missing or duplicate job IDs
in next-execution configuration, preserving existing unique IDs and all execution
snapshots. A changed configuration increments its version so a pre-deployment
editor cannot overwrite the migrated identities. Subsequent saves retain IDs
through rename, phase changes and reordering. Rollback retains these data-only
identities to keep saved links valid.

Migration regression tests use temporary tables in a disposable PostgreSQL DB:

```bash
MIGRATION_TEST_DATABASE_URL=postgres://... npm run test --workspace=backend -- src/database/migrations/job-identities.postgres.spec.ts
```


### Failed-only attempt persistence

Migration `1791800000000-AddBuildAttempts` adds `test_run_attempts`, artifact/ingest attempt ownership, an effective-attempt pointer on items, and a unique active-attempt constraint. Initial and rerun outcomes are stored on attempts; execution items remain the cumulative current-result projection. Result acceptance locks the run/attempt and commits history, pointers, parent statuses, diagnostics, and totals together. Attachment uploads are staged first and deduplicated by attempt/item/storage key. Current-item details filter by effective attempt; earlier evidence stays available through attempt-scoped links.

The run response includes current build attempts; historical execution detail includes its own attempts. Attempt routes under `/test-runs/:id/executions/:executionId/attempts/:attemptId` provide `report-inputs`, `raw-report`, `report-links`, and `evidence-links` with READ_TEST_RUNS; `reports` and `finish` require EXECUTE_TEST_RUNS. Every lookup validates the run/execution/attempt tuple. Report publication validates the accepted input manifest and cumulative JUnit outcomes, then switches versioned pointers only if no newer attempt exists. Report publication never executes tests.

If dispatch times out, Testsaurus still tries to correlate the attempt with GitHub. After confirming
that no workflow is queued or running, use **Mark attempt interrupted** in the current build's
attempt history to release it. Earlier outcomes remain intact. A late callback is accepted only
until a newer attempt exists. The workflow finalizer uses the same `finish` endpoint.
