# Final repair review fixes

RequestFeedback = false

The user approved all four fixes from the final code review. Preserve the existing uncommitted migration consolidation.

## Changes

- Extract worker evidence preparation into a small module used by the real worker and regression tests. Recreate its private evidence directory for each batch so later batches work and cannot read stale attachments. Include the module in the worker image.
- Add the optional repair opt-in to backed-up test-run records and restore it only for successfully restored automated runs. Missing fields in older backups default to false; unmatched workflows restored as manual stay opted out. Keep backup schema version compatibility.
- Hydrate idempotent ingest responses with the stored execution ID. Preserve explicit-target conflict checks and the current execution pointer.
- Distinguish paused queued work/publication from cancelled work in Repair Lab copy, including after repairs are re-enabled. Keep active-work cancellation behavior unchanged. Follow DESIGN.md and the existing text styles.

## Validation

Exercise 45-case orchestration with actual filesystem evidence preparation, evidence replacement/redaction, real backup ZIP serialization/restoration with mocked storage/database boundaries, older backups and missing workflows, same-key ingest replay after a newer execution, and queued/cancelled UI messages. Run affected worker/backend/frontend suites and typechecks, then update the AST graph. No live jobs, AI calls, PRs, deployments, commits, pushes or database resets are part of this fix.

## Results

- Worker suite: 74 passed. The 45-case regression uses the same evidence module as the worker across three batches and checks stale screenshot removal, text redaction and completion without code preparation.
- Backend test-run, backup and dashboard-backup integration suites: 140 passed. ZIP round trips preserve both enabled and disabled flags; missing legacy fields, manual runs and unmatched workflows remain disabled. Replay tests preserve the original execution even after a newer build is current, without rewriting results or changing the current pointer.
- Repair detail frontend suite: 18 passed. Cancelled jobs never promise resumption, whether the run is enabled or disabled; queued work and pending publication keep their paused guidance.
- Backend and frontend typechecks, worker syntax checks and `git diff --check` passed. Updated the AST graph.
- Included the new evidence module in the worker Dockerfile. The running worker was not rebuilt/restarted; deploying the fix requires rebuilding its image. No application data or external services were changed.
