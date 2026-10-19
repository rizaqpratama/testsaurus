# QA-approved fix preparation and draft PR

RequestFeedback = false

Status: implemented and verified locally; approved by the user selecting “Prepare the fix, then open a draft PR”.

## Behavior

New investigations diagnose all failures without preparing code changes, then
finish as Ready for QA review. QA's explicit Create draft PR request starts a
second worker pass to reassess the saved failures, prepare only safely classified
automation fixes, and publish a draft PR if an actual eligible patch results.
Unknown/application/environment findings never authorize edits by themselves.
When no safe patch can be prepared, save the blocker and return to QA with no PR.

## Implementation

- Extend JSONB build state with a review/repair stage and a saved copy of the
  reviewed batches. Keep the original summary and measurements available while
  the explicitly requested preparation pass runs. No schema migration required.
- Initial review workers stop after diagnosis; backend rejects repair checkpoints
  during review. Repair-stage workers recheck the cases, then use existing strict
  eligibility, path, patch, and publication gates.
- Extend the existing publish endpoint to queue preparation for review-ready v2
  reports, including existing job 19. Use scoped locking and the existing durable
  publication-request timestamp to fence duplicate clicks, stale leases, and
  automatic publication without QA intent. Existing saved patches retain their
  direct publication/retry behavior.
- At successful requested preparation, atomically queue publication of the patch.
  If blocked, record an explanatory terminal outcome instead. Preserve review
  token measurements separately and avoid duplicating them in new attempts.
- Show Ready for QA review and Create draft PR on completed summaries. Show
  preparation progress after approval and retain run/permission/publisher checks.
- Update the local handoff copy to match the review-first workflow.

## Verification

Add worker orchestration tests proving zero preparation before QA approval;
backend checkpoint/finish/request tests for scoped and idempotent requests,
preserved findings/usage, safe refusal and publication intent; frontend tests for
the summary-stage button, progress and permission gating. Run isolated PostgreSQL
flow tests when available, affected workspace builds/typechecks, and inspect the
local UI. Rebuild the local idle worker for the new orchestration. Do not click
the live publication button or create a real PR as a test. Refresh graphify.

## Verification — 19 October 2026

- 92 backend unit tests passed across request/controller, checkpoint, service,
  and publication suites. Includes permission metadata and duplicate requests.
- 15 PostgreSQL tests passed in disposable schemas. The new flow verifies an
  initial no-edit review, foreign-run rejection, concurrent QA clicks, a second
  eligible preparation pass, preservation of original findings and attempt token
  accounting, automatic publication queueing only after explicit QA intent, and
  safe refusal when no automation fix is established. Publisher tests use a
  synthetic credential provider and make no real GitHub calls.
- 43 focused frontend tests passed; 48 worker/CLI tests passed.
- Backend/frontend/shared typechecks passed; shared and backend builds passed.
- Verified Build #9 / job 19 in the browser: Ready for QA review and an enabled
  Create draft PR button, with the compact optional local handoff below evidence.
- Rebuilt/recreated the idle local Docker worker. Its build-runner and worker
  hashes match the workspace; startup confirms API-key auth and Composer 2.5.
- Job 19 remains triaged with no request/PR; the live button was not clicked.

No database migration is required. New build states begin in review mode. Existing
legacy states may finish their historical patch workflow but still require a
publication request; completed v2 diagnosis reports can use the new QA request.
