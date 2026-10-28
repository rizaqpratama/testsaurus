# Simplify failed-test retries by reusing the existing runner

Status: implemented locally (2026-10-26). Live GitHub E2E through both entry points is still pending.

## Outcome

Both entry points use the same retry mechanism:

- GitHub: **Re-run failed jobs**.
- Testsaurus: **Re-run failed tests**, which calls GitHub's failed-jobs rerun API for the linked workflow run.

The runner restores its previous reports, selects the failures, executes them through the existing common-base plugin, merges results, and publishes the cumulative build report. Testsaurus retains the same build and its earlier outcomes throughout the retry.

Example: Build #5 starts with 30 passed and 20 failed. GitHub attempt 2 executes those 20 failures. If 15 recover, Build #5 shows 45 passed and 5 failed. GitHub attempt 3 executes the remaining five. Its report shows 50 passed, with earlier failures still available in Allure retry history and immutable report bundles.

This replaces the unpublished custom UUID attempt protocol. It does not undo issue #186.

## Verified starting point

Reviewed branches at the start of planning:

| Repository | Branch / commit | Existing PR target |
| --- | --- | --- |
| Testsaurus | `fix/186-reconcile-skipped-failed-counts` / `89a2e74` | PR #191 → `dev` |
| qa-qax-runner-scripts | `codex/testsaurus-outline-contract` / `e084b30` (also pushed to PR head `draft/186-ingest-parity`) | PR #15 → `master` |
| qa-common-base---py | `feat/junit-tcrefid-attribute` / `3a70d27` | PR #43 → `master` |

The original implementation already has:

- MinIO job-report restoration keyed by plan, job, and `BUILD_NUMBER`.
- `BUILD_NUMBER=github.run_id` in the qa-sort workflow.
- Passed-job detection in `should_skip_job.py`.
- `previous_failed_test_cases/list.yml` selection in common-base.
- Baseline/current JUnit merging in `merge_junit_rerun.py` and `junit_util.py`.
- Raw Allure preservation and cross-job merging in `merge_reports.py`.

The old Testsaurus rerun handler instead dispatched a new workflow and reset execution items. A new workflow run has a different storage key, so the existing restore path could not reliably supply its baseline. Those are integration problems, rather than missing failed-only execution capability.

## Design decisions

### One retry entry point underneath both buttons

Testsaurus calls:

```text
POST /repos/{owner}/{repo}/actions/runs/{githubRunId}/rerun-failed-jobs
```

It does not dispatch a new workflow for a retry. Initial runs and **Trigger GitHub Build** continue to use workflow dispatch and create a fresh Testsaurus build as appropriate.

GitHub keeps `GITHUB_RUN_ID` on a rerun and increments `GITHUB_RUN_ATTEMPT`. Use that pair as the retry identity. Native GitHub attempts start at 1; the UI can display attempt 1 as initial and attempt 2 as rerun #1.

Keep the existing frozen source revision, selected refs, job settings, routing, phase order, and parallelism. A native rerun uses the original workflow inputs. Do not rebuild the job plan from current settings or filter its phases in Testsaurus. The runner skips passing jobs and filters failures inside the original jobs.

Testsaurus retries are limited to the current build. A native GitHub rerun of an older build must be routed to that historical execution only; it must never update the current build's mirror, counts, notifications, or report links.

### Keep and strengthen existing test selection

`nv_runner` and `nv_run_by_test_case_name.py` remain the execution path. Do not introduce another pytest launcher or selection engine.

Extend the existing failed-list format to retain canonical `tcRefId` and the catalog identity already supported by selected lists: feature file, function name, and outline source position. Store node ID/name for readable diagnostics and compatibility with uniquely resolvable older lists.

Apply the same exact matching helper to selected lists and failed lists. Intersect failures with the original job's selected refs. Never select by ambiguous display name, duplicate example value, `_idx`, or a ref outside the original job selection. Keep `_idx` retired.

After merging baseline and current JUnit, regenerate the next failure list from the cumulative failures. This retains a previous failure if its retry result was missing, even when the current pytest invocation reported no new failures.

### Reuse the existing report pipeline

Keep `run_phase_d`, `merge_junit_rerun.py`, `junit_util.py`, and `merge_reports.py` as the cumulative report pipeline.

- JUnit merge identity: normalized `tcRefId` when present. A malformed explicit ref is an error, not a reason to fall back to class/name. Legacy class/name fallback is allowed only when unambiguous.
- Merge baseline plus current results with the current outcome replacing only its exact ref. Retain explicit skips and previous results not reported by the retry.
- Detect duplicate/conflicting refs before an ordered map can silently overwrite them.
- Preserve raw Allure results, containers, and attachments across restores. Derive Allure history identity from the canonical ref so equal-valued outline rows remain distinct.
- Keep the attachment/UUID collision fixes. Allure retries must resolve to the same current outcomes as cumulative JUnit; timestamps/order must make the newest execution current.
- Reuse the existing Allure generation step after raw inputs are merged. Do not rebuild reports by scraping generated HTML.
- Include restored reports from passed jobs in the final total even though those jobs do not execute tests again.

Store immutable report copies per native GitHub attempt. The logical build/job identity remains stable; the attempt number versions its artifacts. Restore the latest valid earlier snapshot for that same run/job/revision, never another build or a partially written snapshot. A convenience latest pointer may remain, but it is not the authority when selecting the baseline.

Retain the raw accepted bundle and its digest once uploaded. Report-only recovery invokes the same merge/generation helpers against those retained inputs. It publishes generated output for the same accepted input identity without re-running pytest or replacing raw evidence. A report-only update can change report pointers, but cannot reapply results or replace a newer attempt's reports. Reuse the normal ingest route with an explicit report-only update rather than retaining the UUID report-composition API.

### Minimal Testsaurus tracking using existing entities

Use `TestRunExecution` and `TestRunIngest`; remove the separate `TestRunAttempt` lifecycle.

Add native GitHub provenance to the ingest DTO and stored ingest records: execution ID, GitHub run ID, positive attempt number, source revision, source digest, immutable raw artifact reference, summary/diagnostics, and generated report references. Keep sufficient outcome/evidence references for history without creating a second result database.

The execution records the latest observed native attempt and points to its accepted cumulative ingest. Artifacts/current item evidence use ingest ownership so earlier attachments remain accessible without appearing as current evidence.

Result acceptance runs under an execution lock:

1. Resolve the explicit execution and verify its run/project/repository/source ownership. Bind an initial workflow only to its matching pending execution. Never route an unknown or mismatched GitHub run to the current build as a fallback.
2. Validate the native attempt against the latest observed/accepted attempt and the report's provenance. Source revision and original selection cannot change during a retry.
3. Treat the same native attempt plus the same retained raw digest as an idempotent replay.
4. Reject replacement raw bytes for an already accepted native attempt. Report-only publication follows the separate rule above.
5. Reject stale callbacks for the current projection once a newer native attempt has started or been accepted.
6. Apply cumulative results through the issue #186 matcher. Preserve previous outcomes for missing evidence and show diagnostics instead of fabricating retry skips or passes.
7. Persist current results, ingest history, report pointers, and diagnostics together. Publish checks/notifications from that accepted cumulative state.

Keep minimal start/finish reporting using native GitHub identity. The workflow reports started/completed/report-failed status through one execution-scoped GitHub status callback. It updates execution status and native attempt metadata; it does not reserve a custom attempt or clear results. A finish without fresh results marks the execution incomplete/failed with previous outcomes intact.

Testsaurus checks GitHub's actual run status before requesting another retry. GitHub remains the authority for queued/running/completed state. On transport uncertainty, reconcile that same run instead of reserving a UUID indefinitely. Reconcile on relevant reads/retry requests; no new background orchestration service is needed. Native GitHub start/finish callbacks use the same path so the UI reflects retries started outside Testsaurus.

## Work by repository

### 1. Common-base: exact identity in the existing failure list

Files:

- `src/nv/base/plugins/nv_run_by_test_case_name.py`
- `src/nv/base/utils/nv_bdd_catalog.py`
- Existing Testsaurus/JUnit identity helpers and focused unit tests.

Tasks:

- Capture canonical ref/catalog metadata for failed pytest items and serialize it into the existing YAML list.
- Read selected/failed entries through the same matching helper; reject ambiguity instead of broadening the selection.
- Preserve canonical JUnit/Allure labels, source-position row identity, automated-run sync protection, and `_idx` retirement.
- Keep legacy name lists only where they resolve uniquely. Otherwise give an actionable fresh-baseline message.

### 2. Runner: reuse restore → select → execute → merge

Files:

- `run.sh`, `lib/minio.sh`, `lib/plan_orchestration.sh`
- `prepare_job_env.py`, `resolve_test_selection.py`
- `junit_util.py`, `merge_junit_rerun.py`, `merge_reports.py`
- `testsaurus_ingest.py`, `write_restored_report_provenance.py`
- Existing report, selection, and orchestration regression tests.

Tasks:

- Remove the UUID condition that bypasses baseline restoration.
- Restore/version artifacts using GitHub run ID and native attempt number. Keep stable collision-safe job identity across the initial execution and all retries; do not put attempt number into logical job ownership.
- Validate baseline run, source revision, selected refs, job ownership, and completeness before reusing it.
- Skip clean restored jobs; execute exact cumulative failures in failed jobs through the existing plugin. Failed-only retries must not inherit force-full or ignore-previous-errors options that would broaden the selection; full execution requires a fresh build.
- Derive a missing/stale failure list from a valid cumulative JUnit/catalog. If neither source can safely identify failures, stop with a fresh-baseline instruction rather than silently executing every scenario.
- Validate retry coverage before merging, preserve missing results, and regenerate remaining failures from merged JUnit.
- Carry native attempt metadata through all callbacks. Retain source ZIPs until ingest succeeds.
- Keep the corrected managed tag expression in both `job.env` and `container.env`.
- Remove `compose_attempt_reports.py` once its report/history guarantees are covered by the existing merger tests.

### 3. Testsaurus: native GitHub retry and cumulative ingest

Files/modules:

- `backend/src/test-runs/test-runs.service.ts`, controller, ingest DTO/entity, execution/item/artifact entities.
- Existing GitHub integration service, shared types, and dispatch-plan serialization.
- `TestRunModeSections`, `TestRunDetail`, and history/report components.

Tasks:

- Change `rerunGithubBuild()` to invoke GitHub's failed-jobs rerun endpoint for the linked execution. Do not reset execution items, issue another workflow dispatch, or create a custom attempt.
- Validate current-build ownership, permissions, GitHub completion/eligibility, retryable selected failures, and usable baseline. Handle API rejection without clearing results.
- Implement the native provenance, ordering, ingest history, evidence ownership, and lifecycle rules above.
- Reuse the existing issue #186 matcher, diagnostics, count calculation, GitHub check publication, and notifications for cumulative reports.
- Show the current build's totals while running and expose native attempt history/report links. Report generation failures remain distinct from test failures.
- Remove custom reservation/recovery UI. Retry availability follows the linked GitHub state plus baseline availability.
- Keep **Trigger GitHub Build** for a fresh execution using updated configuration/code.

### 4. Consumer workflow: qa-sort reference, then qa-cs validation

Update qa-sort's reference workflow and the workflow patch helper; check the qa-cs workflow against that contract.

- Keep `BUILD_NUMBER=github.run_id`; forward `GITHUB_RUN_ATTEMPT` explicitly into runner/container/callback metadata.
- Keep `testsaurusExecutionId` for ingest routing; checkout uses the workflow run’s `github.sha` (no separate source-revision input).
- Remove `testsaurusExecutionAttemptId`, `testsaurusSourceRevision`, UUID environment forwarding, the separate composer invocation, and the UUID finalizer job.
- Use the existing runner entry point and report generation/upload steps. Add the minimal native start/finish status callbacks, with finish running even if tests or report upload fail.
- Verify the actual job dependency graph: rerunning the failed test job must also run its required aggregation/publication steps. In the current qa-sort workflow all internal test jobs run inside `qa-run-test`; do not introduce a new GitHub matrix or regroup jobs.
- Pin compatible common-base and runner revisions for verification. Use the local editable package for local checks and a built prerelease package/wheel for live checks; do not reintroduce runner code tied to a special `.ci/common-base` checkout path. Both entry points must use the same scripts and selected test source.

## Remove from the unpublished implementation

After equivalent tests pass, delete:

- `test-run-attempt.entity.ts`, `test-run-attempts.service.ts`, and their module wiring.
- `failed-rerun-plan.ts` and UUID-only plan-filtering tests.
- UUID attempt reservation/binding, report-input/raw/report/evidence/finish APIs, and their DTO/types.
- `executionAttemptId` / `effectiveAttemptId` ownership, replacing needed evidence links with ingest ownership.
- `NV_QA_TESTSAURUS_ATTEMPTS` forced normalization and related custom settings/markers.
- UUID-specific workflow declarations, workspaces/storage suffixes, publisher code, UI states, and tests that only assert that protocol.
- `compose_attempt_reports.py` and duplicated composition logic after transferring meaningful JUnit/Allure regression fixtures into the retained helpers.

Keep issue #186 reference parsing, diagnostics and QA guidance, explicit skip handling, duplicate/foreign-ref protection, source-position selection, report provenance/idempotency, attachment collision fixes, saved job identities, and explicit phase order.

Replace unpublished UUID-specific migrations with the smaller native provenance/ingest ownership schema. Check both a fresh database and a local database that already applied the UUID migrations. Use a targeted cleanup migration where needed; do not reset the database or delete user-created test runs. Preserve any recorded evidence before removing obsolete ownership columns.

## Edge behavior to make explicit

- Missing baseline on a retry: actionable failure / start a fresh build; no silent full-suite fallback.
- No test results ever produced due to setup/infrastructure failure: explain that a fresh initial execution is required when there is no safe baseline. Retry support does not invent a failure list.
- Attribution drift or ambiguous refs in the baseline: retain evidence and direct QA to fix the definitions and create a fresh build; do not guess which tests to retry.
- Failed Testsaurus check but no failed GitHub jobs: explain the report/drift problem; do not fall back to workflow dispatch behind the retry button.
- GitHub run too old/deleted or token missing Actions write access: show GitHub's actionable error and keep results. Use a new build when GitHub cannot rerun the original.
- Native **Re-run all jobs** may still reuse passed job reports under the runner's existing behavior. A genuinely fresh full execution uses **Trigger GitHub Build**; document the distinction.
- Runner restore is always scoped to the original run/job/revision. Historical reruns cannot overwrite a newer Testsaurus build.

## Verification and acceptance

### Local automated checks first

No live GitHub trigger is required for these checks:

1. Common-base: duplicate outline values, multiple Examples blocks, flattened explicit row refs, duplicate scenario names in different files, exact failed-list metadata, legacy unique-name lists, and an empty/malformed/ambiguous list. No selected item means no accidental full collection.
2. Runner with temporary artifact storage and mocked external commands: initial 50 scenarios → 30 pass/20 fail; restore and execute exactly 20; then 45/5; restore and execute exactly five; then 50/0. Verify skipped/not-executed items are excluded and passed jobs are restored for reporting without being executed.
3. Reports: canonical JUnit replacement and total conservation; same-name distinct refs; explicit skips and failure-with-skipped-steps; duplicate/invalid refs; missing retry results retain failures; repeated restores; multiple jobs; attachment filename/UUID collisions.
4. Real Allure CLI: 50 current cases, 50 final passes, original failures retained as retry evidence, equal-valued rows kept separate, correct attachment content, and JUnit/Allure agreement. Exercise report-only regeneration without invoking pytest.
5. Testsaurus with mocked GitHub HTTP: both native and UI-started callbacks accept attempt 2/3, rerun API URL is correct, no workflow dispatch/reset occurs, execution routing is exact, replays are idempotent, stale/different-digest callbacks cannot overwrite results, and finish/report failures retain outcomes.
6. Schema/type/build checks on the touched workspaces, migrations on clean and already-used local databases, and issue #186 regression tests remain green.

### One live verification through each entry point before rollout

Use a small QA fixture with intentional failures and exact outline rows:

- Create one fresh managed build as the baseline.
- Click **GitHub → Re-run failed jobs**; verify the run ID is unchanged, native attempt increments, logs show only the expected failing refs executed, and Testsaurus updates the same build.
- Retry the remaining failures from **Testsaurus → Re-run failed tests**; verify it calls the same GitHub run, not a new workflow dispatch.
- Compare Testsaurus, GitHub check, cumulative JUnit, and Allure totals and history. Confirm no passing scenarios ran again and source revision/job settings stayed fixed.
- Also verify a setup/report-generation failure and recovery without erasing prior test outcomes.

Local checks establish the algorithm and integration contract. The live check establishes GitHub rerun/dependency behavior; do not claim it passed from local mocks alone.

## Delivery sequence

1. Strengthen common-base's existing failed-list identity and regression tests.
2. Strengthen the runner's restore/merge pipeline and demonstrate the local 50 → 20 → 5 execution matrix with real Allure.
3. Switch Testsaurus to native retries and native-identity ingest/lifecycle/history; update the consumer workflow in lockstep.
4. Remove the now-unused UUID protocol, composer, migrations/types/UI, and protocol-only tests. Update docs and existing PR descriptions around the simplified final implementation.
5. Run the focused/full checks appropriate to the changes, then the two live entry-point checks.
6. Publish the compatible common-base version and deploy runner/workflow/Testsaurus together after verification. Until then, keep the existing PRs unmerged and use pinned branch revisions for E2E.

## Official GitHub references

- [Failed-jobs rerun REST endpoint and required permissions](https://docs.github.com/en/rest/actions/workflow-runs#re-run-failed-jobs-from-a-workflow-run)
- [Run ID remains stable; native attempt number increments](https://docs.github.com/en/actions/reference/workflows-and-actions/variables)
- [Rerun behavior, original source revision, and eligibility window](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
