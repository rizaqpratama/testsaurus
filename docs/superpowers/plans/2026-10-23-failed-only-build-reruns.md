# Failed-only reruns within the current build

Status: implemented locally on 2026-10-26 across Testsaurus, shared contracts, qa-qax-runner-scripts, and the qa-sort integration workflow. Local service/report verification passed; authenticated browser E2E and live GitHub CI remain pending. common-base uses its existing canonical refs/labels without additional production changes.

## Product behavior

Re-run Build becomes **Re-run failed tests (N)** on the current build. It retries only executable scenarios whose latest status is `failed` or `error`. Passing, skipped, and unexecuted scenarios are excluded. Outline selection uses exact row refs, such as `TC-1642#2`.

The build number stays unchanged. Each dispatch creates an attempt under that build, with its own selected refs, GitHub run, results, diagnostics, and report artifacts. The build summary represents the latest accepted result of each scenario; attempt history preserves previous outcomes and evidence.

| Event | Tests executed by this attempt | Build summary |
| --- | ---: | --- |
| Initial Build #5 | 50 | 30 passed, 20 failed |
| Rerun #1: all recover | 20 | 50 passed, 0 failed |
| Alternative: only 15 recover | 20 | 45 passed, 5 failed |
| Next rerun after that alternative | 5 | Updated from those 5 results only |

Trigger GitHub Build remains the action for a new full build. Historical builds have read-only attempts; failed-only reruns are available only on the current build. No eligible failures means no rerun.

## Verified current gaps

- `TestRunsService.rerunGithubBuild` dispatches all saved executable items, then calls `resetExecutionItems`, which clears every item's outcome and deletes its artifacts.
- `resolveGithubDispatchContext` reuses complete saved plan YAML; when absent it compiles the live layout. Neither path filters jobs to failed refs.
- `sendGithubDispatch` sends a branch ref, not the stored commit. The execution has one GitHub run slot, so rerunning replaces the previous association.
- Ingest can update matched items, but it has no persisted attempt selection boundary or per-attempt outcome history. Missing-result handling, diagnostics, artifacts, and callback routing need attempt-aware behavior.
- Local Build #5 is execution 361: 30 passed, 20 failed, branch `master`, no commit, no saved plan YAML, and no linked GitHub run ID. Exact historical configuration cannot be reconstructed from this row alone.
- Runner `testsaurus_ingest.py` already accepts an optional UUID `NV_QA_TESTSAURUS_EXECUTION_ATTEMPT_ID` and includes it in the payload/key; backend ingest DTOs do not yet declare that field. Extend this contract rather than adding a second attempt-ID scheme.
- Runner `junit_util.testcase_key` currently merges by classname/name, not canonical ref. Its Allure merger renames conflicting files without rewriting their JSON references.
- `lib/plan_orchestration.sh` restores job archives, can set `skip.job`, and merges a baseline back into current JUnit before callback. That behavior must be isolated from attempt-delta ingestion.
- Shared layout serialization preserves configured phase order, but runner `parse_job_config.list_phase_batches` orders P0–P4 before custom phases. A rerun cannot promise original orchestration without resolving this mismatch.

## End-to-end contract and boundaries

Use the existing rerun route with new failed-only semantics; add attempt-list/detail and report-publication APIs as needed. Retain the existing full-build dispatch action. The only new user action is retrying failures, not a new job-plan editor or general workflow engine.

| Identity | Meaning |
| --- | --- |
| `runId` | Testsaurus test run |
| `executionId` | The unchanged build, e.g. Build #5 / execution 361 |
| `executionAttemptId` | Server-issued UUID for the initial attempt or a rerun |
| Attempt number | Initial / Rerun #1 / Rerun #2; independent of GitHub's run attempt counter |
| `tcRefId` | Canonical scenario or outline-row identity within this build |
| GitHub run ID + run attempt | External execution provenance, not the authority for selecting a Testsaurus build |

Every rerun carries all three Testsaurus identities through dispatch, workflow inputs, runner environment, stored manifest, callback, and report publication. Validate ownership and configured project scopes on every endpoint; IDs are routing metadata, not credentials. A provided but invalid attempt ID is rejected, never downgraded to legacy routing.

Lifecycle: reserve attempt and manifest → dispatch → run filtered jobs → upload immutable delta bundle → ingest/accept scoped results → generate cumulative reports → publish versioned report pointers. Result completion and report readiness are separate states. Report failure leaves accepted results intact and reports marked pending/failed, allowing report-only retry.

Idempotency: one accepted final outcome per attempt. Repeating identical bytes returns the existing result; a different digest for an already-finalized attempt is a conflict. GitHub's native re-run is not another Testsaurus attempt and must not silently overwrite it; use the Testsaurus action to reserve another attempt.

## Implementation sequence

### 1. Persist attempts and their evidence

Add a build-attempt record with a UUID identity containing execution ID, attempt number, initial/rerun type, selected item IDs and canonical refs, frozen dispatch configuration, lifecycle state, GitHub run identity, and source report location/digest. Store immutable per-item attempt results, including step evidence and diagnostics. Associate artifacts and ingest records with their attempt. Persist selected-ref-to-job ownership and source revision in the original build snapshot; reruns inherit this mapping.

Keep existing build items as the current-result projection to avoid rewriting build-summary consumers. Each item points to its effective attempt result. Current details show that attempt's evidence; the attempt selector exposes earlier screenshots, errors, and steps. Never delete original evidence when starting a rerun.

Capture the initial attempt for new builds. Backfill legacy item outcomes and available evidence as an initial attempt without inventing GitHub metadata or raw report bundles.

### 2. Dispatch only the remaining failures

- Validate on the server that the execution is current, completed, and has no active attempt. Enforce one active attempt per build under a database lock/constraint.
- Snapshot eligible failed/error item IDs and exact refs. Do not widen partial outline selections into whole-feature or whole-outline selection.
- Derive the rerun plan using the orchestration rules below. Never re-route from current tags or current next-build settings.
- Dispatch with explicit execution ID and attempt ID, a name such as `Build #5 — Rerun #1`, and the filtered plan. Runner selection must execute exactly that manifest. Reserve the attempt before dispatch so a fast callback has a target. A definite rejection closes the attempt without clearing results; an uncertain dispatch timeout requires correlation/reconciliation before another dispatch, avoiding duplicate jobs.
- Keep item results intact while the attempt is queued/running; show separate rerun progress. Dispatch rejection, cancellation, or infrastructure failure leaves existing results and evidence intact.
- Pin source checkout to the build's captured revision and retain its dependency/configuration snapshot. Workflow dispatch may use the saved branch, but runner checkout must receive the pinned SHA separately. A run against updated code/dependencies is a new build.

Legacy policy: recover original configuration/revision from trustworthy linked metadata where available. If required dispatch context is missing, offer a new build with current settings rather than silently mixing configurations. This applies to the currently inspected Build #5 unless its provenance can be recovered.

### 2a. Filter the saved orchestration plan, including groups and phases

The current explicit layout has ordered phases and jobs with scenario assignments. Older plans may contain tag-routing groups. Those routing groups choose scenarios; they are not automatically separate scheduling barriers. Preserve the existing execution semantics rather than introducing a new grouping model.

1. Resolve initial job assignments to exact executable refs while freezing the full build. Expand a base outline ref against that build's frozen rows before intersecting failures.
2. For each original job, compute `originalExactRefs ∩ failedExactRefs`. Never use title matching, broaden to tags, or compress a failed row back into a base ref.
3. Keep original stable job/phase identities, surviving job order, environments, automation mode, timeout/retry settings where supported, and parallelism limits. Drop empty jobs and then empty phases/groups represented by the plan. Do not mutate the stored original plan.
4. Persist explicit phase order in the dispatch document and teach the runner parser to honor it. Use the old P0–P4 ordering only for legacy documents without explicit order; apply the same contract to initial builds and reruns.
5. Preserve within-phase concurrency and the barrier between surviving phases. Keep the current continue-after-job-failure behavior; this change does not introduce fail-fast or dependency scheduling.
6. Run ordinary setup/teardown for each surviving job. If tests themselves depend on a passing scenario running first, report that unsupported dependency rather than silently executing extra scenarios.
7. Require every selected failed ref to have exactly one original job owner. Existing explicit layout validation rejects duplicate assignments; ambiguous legacy routing must be corrected or started as a new build before failed-only retry. Do not invent multi-environment result aggregation in this feature.

Example: original jobs A (10 passed), B (3 failed), C (17 failed + 20 passed) become jobs B (3 refs) and C (17 refs), in their original phases. Empty phases disappear. The attempt manifest contains exactly 20 refs; the build still contains 50.

Runner isolation rules:

- Include Testsaurus attempt identity in workspaces and object-storage paths, even when Build #5 is reused. `BUILD_NUMBER`/GitHub run numbers must not stand in for Testsaurus build identity.
- A new Testsaurus attempt starts with clean execution inputs. Do not restore old `skip.job`, old selected YAML, or `previous_failed` lists into that workspace. The server manifest is the selection authority.
- Fetch old raw bundles only into a separate report-composition directory. Resume of the same attempt may reuse only artifacts matching that attempt ID, manifest digest, job identity, and revision.
- Capture unmodified attempt JUnit before any baseline merge. Do not call the current baseline/current JUnit merge on the callback delta. A restored baseline cannot make a missing rerun report look complete.

### 3. Apply rerun results as a scoped update

- Route callbacks by execution ID + attempt ID and validate their GitHub identity. Do not fall back to the current build for an attempt callback. Propagate this context through workflow inputs, runner metadata, and ingest DTOs.
- Accept only results belonging to the attempt's selected items. Unexpected, ambiguous, or duplicate refs become visible diagnostics and cannot overwrite another item.
- Replace the current result only for a selected item with a valid new result. A reported skip remains a skip. Missing results retain the previous outcome and mark the attempt incomplete; they never manufacture a pass or erase a failure.
- Stage and validate raw reports/attachments, then save result history, update current-item pointers, recompute outline parents and the cumulative build summary, and complete the attempt in a database transaction. Storage upload can precede the transaction; publication follows commit. No database transaction spans external uploads/report generation. Artifact/report failures must remain visible and retryable.
- Preserve relevant diagnostics for untouched items. A successful subset rerun must not erase unresolved evidence elsewhere in the build.
- Make callbacks idempotent per attempt/report digest. Duplicate or late callbacks cannot revert a newer accepted result. Final build status uses the cumulative summary plus unresolved diagnostics/completeness.
- Accept valid results from a partial attempt, retain missing items' old results, and expose incomplete coverage explicitly. Passing item totals alone cannot clear a build-level incomplete/drift condition. Separate active-attempt progress from the cumulative outcome so refresh/polling does not reset the 30 untouched passes.

### 4. Compose Allure and JUnit reports

Retain immutable **raw** report bundles for every attempt: JUnit XML, Allure result/container JSON, and attachment files. Generated HTML is an output, not the merge input.

- After delta ingest succeeds, return an accepted-result manifest and immutable baseline/attempt bundle references. Reuse runner report-generation tooling to combine the initial raw Allure results with accepted rerun results, then regenerate the cumulative Allure report. Keep every attempt's report separately accessible. Only validated results contribute; unexpected/quarantined records remain in raw archives but cannot change cumulative report totals.
- Preserve unique result UUIDs, attachment/container references, and consistent test identity across attempts. Verify distinct outline rows (including identical values) remain distinct, and the same row across attempts groups as a retry. Scope identity to the build's execution item/job as appropriate.
- If collision handling renames a file or UUID, rewrite all corresponding attachment/container references. Merely prefixing the filename is insufficient. Validate referenced files before publication.
- Allure's latest attempt becomes the displayed outcome and earlier failures remain under Retries. Recovered cases should retain their failure-to-pass history rather than appearing to have passed initially.
- Produce cumulative JUnit with **one latest testcase per canonical scenario ref**. Replace the runner's classname/name key with canonical `tcRefId` for this attempt-aware flow; require unique selected refs. Preserve legacy matching only outside the new flow. Do not append 20 rerun cases to the original 50 and report 70 tests. Keep the 20-case rerun XML as its immutable attempt artifact.
- Ingest the attempt delta, not the cumulative bundle as another fresh test attempt. Publish versioned cumulative artifacts associated with the accepted attempt; expose one current report link on the build. Report generation can be retried independently without rerunning tests.
- Reuse existing runner storage/report tooling; resolve input bundles from recorded attempt locations, not mutable “latest” paths. Validate manifest and digest before composition.
- If legacy raw Allure files are missing, retain available report links and disclose that a complete cumulative Allure report cannot be regenerated. Do not synthesize missing original steps/screenshots from JUnit.
- Publish cumulative reports through a report-only callback carrying attempt ID and accepted revision/digests. Reject stale publication after a newer attempt completes. Report generation failure must not turn into another test dispatch or roll the current report link back.

Reference: https://allurereport.org/docs/history-and-retries/ describes combining raw results with the same history ID in one launch to display earlier results as retries. Validate this against our installed Allure version and emitted identities.

### 5. Update the interface and integration output

- Replace the action/confirmation text with `Re-run failed tests (20)`, explicitly stating that 30 passing results remain and this creates an attempt within Build #5.
- Hide/disable the action on historical builds, while busy, or when no failures remain. The server enforces the same conditions.
- Show initial attempt and reruns with selected count, outcomes, timestamps, GitHub links, and original report links.
- Show cumulative totals and the current cumulative Allure/JUnit links on the build. Mark recovered scenarios as passed after retry and allow inspection of original failure evidence.
- Separate “this attempt: 20 passed” from “Build #5: 50 passed” in existing check/notification summaries. Preserve earlier GitHub run links. No new notification destinations are introduced.

## Repository work packages

| Package | Concrete areas | Done when |
| --- | --- | --- |
| Testsaurus persistence/API | `backend/src/test-runs/` entities, migrations, service, controller, ingest/dispatch DTOs; shared types | Initial/rerun attempts and original evidence persist; UUID routing, scope validation, idempotency, and summary updates work |
| Shared orchestration | `shared/src/job-plan.ts`, layout compilation and plan-summary tests | Frozen exact job ownership and explicit phase order survive filtering and serialization; filtered preview matches dispatch |
| Testsaurus UI | `frontend/src/lib/api/test-runs.ts`, `TestRunDetail.tsx`, `TestRunModeSections.tsx`, existing plan display | Failed-only count/action, attempt progress/history, original evidence, and cumulative reports are visible; read root `DESIGN.md` first |
| Runner execution | `testsaurus_ingest.py`, environment forwarding, `parse_job_config.py`, `resolve_test_selection.py`, `lib/plan_orchestration.sh`, `lib/minio.sh` | Only manifest refs execute in the original surviving phase/job order; clean attempt paths; original and new GitHub identities preserved |
| Runner reports | `merge_reports.py`, `junit_util.py`, `merge_junit_rerun.py` and publication plumbing | Attempt delta is separate; cumulative JUnit has unique canonical refs; real Allure generation preserves retries and attachments |
| common-base | Lifecycle Allure labeling/identity and exact-row selection regression tests | Same ref keeps retry identity; distinct rows keep distinct identity; existing selection remains exact |
| qa-sort workflow | `.github/workflows/run-test.yml` and integration documentation/template | Accept and forward execution ID, UUID attempt ID, source revision, and filtered plan into all relevant jobs |
| Local harness | Extend existing runner host-side tests and Testsaurus test fixtures; optional Playwright spec under `e2e/` | A repeatable 30/20 → 50/0 scenario works without GitHub, QA storage, or production services |

common-base is a verification gate, not an assumed no-op: run an actual small pytest-bdd scenario set through initial and subset runs, including equal-value rows. If native Allure `historyId` collides or changes with subset collection, emit a deterministic identity scoped by canonical row ref and execution context before report output. Keep attempt ID out of retry identity. Preserve canonical `testsaurus.ref` labels. If identities are already correct, no additional production change/release is needed beyond the existing fixes.

The workflow's reported source SHA must come from the actual pinned checkout, not blindly from `GITHUB_SHA` (which can describe the dispatch/workflow revision). Distinguish these in stored provenance. Reuse current workflow/runner integration patterns, including downstream patching tooling where applicable; document the required input upgrade.

## Local verification first

No access to live CI is required for the core acceptance gates. Do not use the user's current Build #5 as a destructive test fixture.

### Gate A — host-only contracts and orchestration

Extend the existing runner `test_plan_orchestration.py` harness (mocked job execution) and shared/backend focused tests. Use the real plan parser, selection resolver, payload builder, and report merging; substitute only external job execution, GitHub dispatch, and storage transport.

Assert selected refs and execution logs rather than just successful exit codes: 20 exact refs dispatched; passing job removed; empty phase removed; explicit custom/P phase order respected; parallelism bounded; phase barriers respected; all refs have one owner. Cover stale restored archive/skip markers and ensure they cannot suppress selected failures or contaminate delta XML. Capture payload IDs/digests and verify the backend receives the same manifest identity.

### Gate B — real producer and report fixtures

Create an isolated tiny pytest-bdd project using the local common-base checkout (no release needed). Use deterministic failure toggles, ordinary rows, flattened refs, and equal-value outline rows. Generate real JUnit and raw Allure results for initial and failed-only attempts. Use a generated 50-item fixture for the full count example.

Run the installed supported Allure CLI against the composed raw directory. Check generated summary data, unique test identities/retry counts, and referenced files; inspect representative recovered scenario screenshots/logs. Verify cumulative JUnit has 50 unique refs and attempt JUnit has 20. Also cover two successive reruns and filename/reference collisions. If the Allure runtime is unavailable, record this gate as pending rather than claiming report merging verified.

### Gate C — local service integration

Against a disposable database and local object storage, seed a complete baseline including plan, revision, raw bundles, and original evidence. Use a fake GitHub dispatch adapter/HTTP endpoint to capture the real request. Feed runner-generated delta artifacts through the actual ingest endpoint using a scoped test API key. Fetch attempt history and build summary through the API and verify stored artifacts.

This verifies the real selection → orchestration → reports → ingest → cumulative result path with fake external transport. Keep it distinct from a live GitHub E2E claim. Existing `e2e/` global setup unconditionally starts Docker; merely setting `E2E_BASE_URL` does not bypass it. If Docker remains unavailable, use host-run service integration plus the runner harness. Any browser test using already-running disposable services needs an explicit separate config/setup path, not an accidental connection to the user's data.

### Gate D — local browser, when runtime is available

Use the existing fake-auth/MinIO/Testcontainers stack or a deliberately configured host-services equivalent. Add one meaningful Playwright flow: open a seeded current build, click failed-only rerun, observe unchanged passes while running, deliver the 20-result callback, then verify 50 passed and navigate original vs rerun evidence/report links. Cover one historical-build/no-failures disabled-action case at the API/component level; avoid redundant browser permutations.

## Acceptance matrix

1. Seed a 50-scenario build with 30 passed/20 failed and original attachments. Rerun executes exactly the 20 failed refs; all pass; cumulative UI/JUnit/Allure show 50 passed, not 20 or 70. Original failure evidence remains inspectable.
2. Fifteen recover and five fail: cumulative 45/5; next attempt selects only those five.
3. One failed outline row reruns without passing siblings; flattened refs and duplicate-value rows retain exact identity through selection, callback, and Allure retries.
4. Cover legitimate skips, missing/unmatched/extra results, unresolved diagnostics, dispatch rejection, cancellation, callback replay/out-of-order delivery, concurrent clicks, and artifact/report generation failure. No untouched passing result is changed.
5. Verify historical rerun rejection, no-failure behavior, legacy missing provenance, and new-build behavior. Source revision remains pinned even if the branch advances.
6. Generate a real cumulative Allure report from a controlled fixture and inspect its totals, retry navigation, screenshots, and logs. Verify cumulative JUnit has exactly 50 unique canonical refs.
7. Verify local fake dispatch receives the frozen filtered per-job plan and explicit identities. The global list, per-job refs, actual executed refs, delta report, and accepted-result manifest must agree.
8. Verify attempt result commit succeeds even if subsequent cumulative report generation fails; retry generation alone and publish the correct current link without running tests again.

## Delivery and rollout order

1. Implement shared contracts and additive migrations, then initial-attempt capture and scoped result storage. Preserve existing build-read APIs and legacy ingest compatibility for ordinary initial builds. New reruns require the new contract; never silently use old full-rerun fallback.
2. Implement frozen plan filtering/phase ordering and runner/workflow propagation. Expose the failed-only action only when the configured integration supports the new protocol; provide an actionable upgrade message otherwise.
3. Implement delta/cumulative report separation, canonical JUnit merging, Allure retry composition, and report-only publication. Resolve the common-base identity gate before releasing anything that needs it.
4. Implement UI attempt history/progress and updated summary/report consumers. Stop calling the destructive full-execution reset path for reruns.
5. Complete local gates A–C; gate D when browser/full-stack runtime is available. Record executed commands/results and pending checks with the implementation, rather than treating fixtures as proof of live CI connectivity.
6. Publish common-base only if additional producer changes are required, update the qa-sort lockfile, and deploy compatible backend, runner, and workflow changes before enabling the UI. Verify a version/capability marker rather than assuming a branch name proves compatibility.
7. When live CI is available, create a fresh full integration build with complete provenance and reports; deliberately fail a small subset; rerun via Testsaurus; verify source revision, filtered jobs, callbacks, attachments, cumulative totals, and report links. This is the only external-environment gate and can remain explicitly pending while local implementation is reviewed.

Deliver in reviewable commits by package with contract dependencies kept explicit. No package publication, workflow trigger, or deployment was performed during local implementation. Keep the current full-rerun behavior disabled once the action changes semantics.


## Implementation verification — 2026-10-26

- Fresh isolated build through public ZIP ingest: 30 passed / 20 failed, then a 20-scenario attempt, then 50 passed. Real Allure generation and server-side cumulative JUnit/manifest validation succeeded. Earlier screenshots/log attachments and raw bundles remained available. No existing test-run rows were changed.
- Fixtures cover concurrent reservations, duplicate/conflicting callbacks, unexpected/missing refs, interrupted attempts, delayed callbacks after newer attempts, report generation failure state, report-only recovery, and attachment ownership/idempotency.
- Focused backend/frontend/shared tests, runner orchestration/report tests, common-base contract tests, and TypeScript checks were run. Check implementation handoff for final counts.
- Generated Allure fixture was opened in the browser: overview shows 50 tests and 100% passed. The separate real-CLI regression verifies 20 earlier failed results retained as retries.
- Workflow parsed successfully with 10 inputs, pinned source checkout, cumulative publication, and independent finalizer. No live dispatch/package publication/deployment was performed.
- The local authenticated app session redirects to Auth0; authenticated browser-flow verification remains pending. The local service fixture uses separate schema/sequences and in-memory object storage, not production external services.

Failed-test reruns are enabled automatically for new builds, with no user setting. Deploy the compatible downstream workflow and runner together with the backend change. Existing Build #5 lacks the required saved provenance and remains unchanged; use a fresh complete baseline for live validation.
