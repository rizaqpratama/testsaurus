# Repair report display-length fix — 21 October 2026

Repair job 5, execution 332 in test run 146, failed during the read-only
reassessment of its QA-requested preparation pass. The prior diagnosis had
completed. Composer 2.5 returned a summary exceeding the schema's 240-character
limit, producing `schema_validation: /findings/0/triage/summary: maxLength`.
The failing call was text-only and used Composer, rather than the DeepSeek image
route. Docker build, provider readiness and sandbox checks were healthy.

## Change

The worker can normalize only triage display `headline` and `summary` fields
when their length constraints are the report's only schema violations. It
shortens the display value with an ellipsis and preserves its entire original
wording in the same finding's reasoning. It rejects the report if doing so
would exceed the reasoning budget, or if original display/reasoning text is
blank. Full schema and domain validation still run after normalization.

The wrapper does not rewrite classification, confidence, recommendation,
baseline, evidence, case IDs, or source references. Invalid JSON, foreign case
IDs, unknown fields, semantic/schema failures and credentials remain rejected.
Normalization neither retries the model nor triggers a provider fallback.
Debug metadata includes only field paths and before/after lengths.

Triage prompts now target an 80-character headline and 180-character summary,
leaving room below their hard limits and directing detail into reasoning.

## Verification and rollout

- Worker suite: 153 passed, including both Cursor and DeepSeek paths, original
  wording retention, unchanged repair gates, Unicode, strict validation,
  credential rejection, case coverage and bounded diagnostic logging.
- Regression executed inside the built Docker image: a 332-character summary
  became 233 display characters, with full original wording retained and the
  repair decision unchanged.
- Isolation and full runtime readiness passed against the local backend.
- Replacement image:
  `sha256:537801d9396b03df54d85752284aef3584d75b2d4e4958b638b122c108299b59`.
- Previous image retained as
  `testsaurus-repair-worker:pre-display-fix-20261021`.

The rollout preserves job 5 and its existing attempt history. No real repair
was requeued, and no PR publication was requested during verification.

## Preparation retry

The explicit report-retry service now also supports failed preparation
reassessment with a complete, matching original review and no accepted current
findings, outcomes, patch or publication. It preserves source, review snapshots
and attempt history, renews the QA draft-PR request, and rechecks repair opt-in,
worker assignment and publishing configuration. Duplicate retries cannot create
another queued attempt.

Backend retry/controller suites passed 67 tests; backend typecheck and build
passed. The backend was restarted with the update. A local operator invoked the
validated retry service for job 5 in run 146, without editing its database state
directly or starting an extra scheduler. The worker claimed attempt 3 and entered
read-only reassessment with all eight original reviewed findings preserved and
the draft-PR request active. Attempts 1 (triaged) and 2 (failed) remain intact.
