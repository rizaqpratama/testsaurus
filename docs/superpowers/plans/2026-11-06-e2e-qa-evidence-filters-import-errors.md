# QA E2E extensions: execution evidence, result filters and feature import errors

Status: Completed and validated November 6, 2026. The complete expanded suite
passed 47/47 tests with no skips in 2.5 minutes.
Baseline: November 6, 2026 — 44/44 E2E tests passed, no skips, 1.9 minutes.
Branch: `test/e2e-migration-journeys`.

## Approved scope

Add three high-priority QA extensions, in this order:

1. Manual execution evidence: notes, assignee and attachments through UI.
2. Run outcome filtering: assert actual visible cases, not only badge counts.
3. Local `.feature` import failure handling, duplicate uploads and recovery.

Use API calls for prerequisites, persistence verification, independent security
checks and cleanup. Perform the behavior under test through UI, with named
`test.step` checkpoints and assertions after each action and reload. Use owned
projects in the disposable stack; never write into the signed-in development app.

After these three extensions, the only deferred journeys in the agreed backlog
are **J21 GitHub integration (dispatch/reruns)** and **J25 Jira delivery**.
AI failure recovery, additional dashboard widgets and interactive authentication
are explicitly excluded by the user. The earlier catalog duplicate/export/bulk
suggestion is not part of this approved follow-up. This scope statement does not
claim exhaustive coverage of every product feature.

## J32: manual execution evidence lifecycle

Mapping: new `e2e/tests/manual-evidence.spec.ts`; retain J08 mixed-verdict and
snapshot checks, J09 protected-download checks and J18 restore integrity checks.

API prerequisites:

- Owned project/folder with two ordinary cases and a manual run containing both.
- Authorized execution actor and two project members with distinct display names.
  Assignment currently stores a display-name string; do not assume a user-ID FK.
- Two small deterministic text attachments with different filenames and known
  bytes: one execution-level file and one step-level file. No real user files.

Named UI checkpoints and exact outcomes:

1. **Save and edit execution notes.** Open the target item, enter multiline notes,
   blur to save, wait for the successful item PATCH and reload. UI and API contain
   the exact text. Edit it again and verify the replacement after another reload.
2. **Assign, reassign and clear.** Select the first member from the UI picker,
   reload and verify the saved display name. Change to the second member, reload,
   then clear the assignment and verify the empty value. The control item remains
   unassigned throughout.
3. **Upload evidence at both levels.** Upload the execution attachment and a
   separate attachment on a known step. Wait for successful upload responses;
   reload. Each filename appears in its correct item/step section and each stored
   artifact belongs to the target item; the step file has the expected step
   identity/index. The control item has no artifacts.
4. **Preview and download exact bytes.** Open each text attachment in the UI
   viewer and inspect its text. Click the viewer's Download link, capture the
   Playwright download and compare the full bytes and suggested filename with the
   fixture. Exercise the browser's authenticated artifact proxy, not a direct API
   download as a substitute for the action.
5. **Delete and clear evidence.** Delete each artifact through its own UI control,
   reload and verify both UI absence and API artifact-row absence. Old protected
   URLs must refuse access and return no file bytes. Clear notes through UI,
   blur/reload and verify the saved empty value.
6. **Verify isolation from execution results.** Notes, assignment and attachment
   actions must not set verdicts, complete steps or change the run summary. Both
   cases remain Not Executed and the run remains not started. The control item's
   original content/evidence remains unchanged. Cleanup deletes the owned project.

Do not invent delete confirmation where the current attachment UI deletes
immediately. Add only minimal accessible labels/test IDs if an existing control
cannot be targeted reliably; follow DESIGN.md for any UI changes.

## J08 extension: outcome filters display the correct cases

Mapping: extend `e2e/tests/manual-execution.spec.ts` after its existing mixed
outcomes/count checkpoint. Reuse its four cases: one Passed, one Failed, one
Skipped and one Not Executed. Do not duplicate setup in a separate happy-path test.

Named UI checkpoints and expected outcomes:

1. **Filter each outcome independently.** Click each status badge in turn. Its
   `aria-pressed` becomes true; exactly its one executable item/title is visible,
   all three other items are absent, and the result indicator says 1 of 4.
   Clear between checks. Include Not Executed explicitly.
2. **Combine and remove outcomes.** Select Failed plus Skipped: exactly those two
   items appear (union), result indicator 2 of 4. Remove Failed: only Skipped
   remains. Remove Skipped: all four return and no status badge remains selected.
3. **Combine with search and recover from no results.** Select Failed and search
   for the passed case title: show the no-match state and 0 of 4, with no item
   rows. Clear search: Failed returns. Clear filters: all four return and the
   no-match state disappears.
4. **Filters cannot mutate results.** Compare API item verdicts, step evidence and
   execution summary before/after filtering. Counts stay based on the complete
   run, not the filtered subset. Clear filters and reload before continuing J08's
   existing frozen-snapshot checkpoint.

Do not require filters to persist across a full reload: current filters are local
component state. Assertions must target item rows/IDs in the run result region,
not sidebar tabs or a title that remains elsewhere on the page.

## J29 extension: duplicate local feature uploads

Mapping: extend `e2e/tests/feature-import-ui.spec.ts` after its existing successful
import and persisted-content checks.

- Upload the exact same file again through the same folder import UI.
- Current local-file contract: each upload creates new cases. Assert exactly two
  additional cases, fresh IDs, identical fixture content/tags and no mutation of
  the original imported cases or unrelated control case. Reload and inspect the
  repeated titles in the correct folder.
- The completion count must report the cases created by this upload, not a
  cumulative total.
- Do not borrow Cucumber Studio's source-ID replay deduplication expectation:
  that separate import path already has its own replay test.
- Deduplicating local uploads would be a product behavior change, not a hidden
  assumption in this E2E extension.

## J33: malformed feature upload and corrected retry

Mapping: new independent negative/recovery test in
`e2e/tests/feature-import-errors.spec.ts`.

API setup snapshots the destination cases, tags and folder background. Use local
fixtures with no tags/background side effects; keep one unrelated existing case.

1. **Reject a file with no usable feature/scenarios.** Upload a `.feature` file
   with malformed/missing Feature/Scenario structure. Show a visible validation
   error; do not show an Import complete success, create cases or alter destination
   tags/background. Reload confirms unchanged stored state.
2. **Reject an invalid outline.** Upload a single outline with invalid examples
   (for example duplicate reserved `_idx` values). Display the validation error;
   the failed scenario is absent and existing data is unchanged.
3. **Correct and retry through UI.** Reopen the picker and upload corrected valid
   content using the same filename. Exactly one case is created; success UI and
   reloaded content match the corrected fixture. No malformed case was retained.

Known implementation finding: `parseFeatureFile` currently returns zero scenarios
instead of throwing for some malformed/empty files, and FolderDetail can report
zero-case success. This test should expose that gap. Add the smallest validation
fix needed to reject unusable input before any background/tag/case writes; do not
make the test accept misleading success just to pass.

## J34: partial import failure and failed-only retry

Mapping: second independent test in `feature-import-errors.spec.ts`.

- Prepare a two-scenario feature with unique titles and no tags/background writes.
- Use a one-shot Playwright route fault scoped to the owned folder's case-create
  POST and the second scenario's title. Return a deterministic 503 only for that
  request. Let the first write and all unrelated traffic use the real backend.
  Remove the route in `finally`; this is fault injection, not API-based importing.

Named UI checkpoints and expected outcomes:

1. **Expose a mid-import failure.** Upload through UI. The first case is saved;
   the second request fails and a visible error appears. The UI must not claim a
   complete two-case import. After reload, exactly the first new case exists;
   the failed case is absent and the unrelated control is unchanged.
2. **Retry the unsaved scenario.** Remove the injected fault and upload a recovery
   `.feature` containing only the failed scenario. Exactly one additional case is
   saved. Reload verifies both intended cases, one copy of each, and their exact
   content. The original successful case retains its ID/content.
3. **Pin the partial-write boundary.** Local imports currently create cases
   sequentially, without whole-file rollback. Do not assert atomicity or automatic
   retry/resume. Re-uploading the entire original file follows the duplicate-upload
   contract above; failed-only recovery is intentional.

## Delivery and validation

- Batch 1: J32 evidence lifecycle and J08 filtering extension; run their focused
  specs and E2E typecheck.
- Batch 2: duplicate-upload extension plus J33/J34 import tests and any minimal
  validation/accessibility fix; run focused import specs and E2E typecheck.
- Keep distinct negative/recovery conditions independently runnable. Shared
  lifecycle checkpoints remain in their owning journey.
- If production code changes, run affected backend/frontend checks and architecture
  checks as appropriate. Use Latch for exploration only if its bridge is available;
  otherwise record the limitation and validate in the isolated Playwright stack.
- Run the complete E2E suite after both batches. Retain the assertions in all current 44 tests;
  do not use test-count growth as the completion target.
- Refresh Graphify after code changes. Update checklist statuses only after passing
  validation, then commit/push meaningful validated batches to the existing branch.
- Exclude generated reports, credentials, browser evidence, `.local/` and `work/`.

## Batch 1 validation — November 6, 2026

J32's complete evidence lifecycle passed in the disposable browser stack: exact
notes, assign/reassign/clear, item/step attachment placement, exact-byte preview
and browser downloads, deletion and unchanged control/results. The J08 extension
passed each outcome, union/toggle, search no-results/reset and immutable evidence
checks. Accessible names were added only to attachment delete and preview-close
controls. E2E typecheck passed. Relevant frontend suites passed 177 tests with
seven pre-existing skips. The complete expanded-suite run follows the import batch;
the integrated baseline at this checkpoint was 44/44. Final validation is recorded below.

## Final implementation and validation — November 6, 2026

- J32: `manual-evidence.spec.ts` passed notes edit/clear, assignment transitions,
  item/step uploads, browser preview and exact-byte downloads, deletion, protected
  stale URLs and control/verdict/summary isolation.
- J08: its existing lifecycle now checks actual filtered rows, individual outcomes,
  union/toggle, search no-results/reset and unchanged saved evidence/summary.
- J29: its existing import lifecycle now pins same-file duplicate creation with
  fresh IDs, exact per-upload counts and unchanged original cases/tag sets.
- J33/J34: `feature-import-errors.spec.ts` passed unusable-file rejection, invalid
  outline rejection, corrected same-filename retry and partial-write recovery.
  Five local fixtures live in `e2e/fixtures/features/recovery/`. The unusable
  fixture contains a would-be background/tag change to prove validation blocks
  those writes as well as case creation.
- Folder Actions import now rejects zero scenarios or empty scenario titles before
  background/tag/case writes, fixing misleading zero-case success. Existing
  successful import behavior is retained. No local-file deduplication or atomic
  multi-case transaction was introduced.
- **47/47 E2E tests passed**, no skips, **2.5 minutes**, with local retries disabled.
- E2E and frontend typechecks passed. The three relevant frontend suites passed
  **177 tests**, with **7 pre-existing skips**. Production containers built and
  started successfully; Graphify AST update completed.

### Reliability findings retained from validation

Five preliminary integrated runs ended 46/47, with failures in existing J20 (three
runs), J09 (one) and J28 (one). These were investigated before the final green run:

- J20 native drag diagnostics showed the case list moving down 36 pixels while
  actor metadata arrived; saved coordinates could land above the intended row.
  The test now waits for actor metadata, acknowledges native drag start, resolves
  the live target with locator hovering, and checks both intermediate orders before
  reloading and verifying the exact persisted reverse order.
- J09 ingests queue report generation asynchronously. The poll now permits the
  transient no-generation state, still rejects a registered failed/unavailable
  generation, and still requires a ready populated report within its deadline.
- J28 streamed text can render before assistant-message persistence. Both model
  journeys now wait for the exact persisted model attribution before assertions
  and card cleanup. This does not add AI failure-recovery scenarios.

No test-wide retries, arbitrary sleeps, skipped cases or removed business outcome
assertions were used to obtain the final result. The green run is a validation
result, not a flakiness benchmark. Temporary native-drag diagnostics, generated
reports, credentials and browser evidence are excluded from commits.

Only J21 GitHub dispatch/reruns and J25 Jira delivery remain deferred in the agreed
backlog. The user's excluded areas remain excluded.
