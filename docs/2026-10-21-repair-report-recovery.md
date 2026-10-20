# Repair report validation and explicit recovery

Run 161, build 4 (execution 359), repair job 2 originally failed with one generic
report error. The attempt ledger recorded Composer usage but no validation reason;
the original cause cannot be reconstructed from that saved record.

## Changes

- Invalid reports now distinguish malformed/truncated event streams, mixed
  sessions, duplicate output, missing completion, output limits, empty reports,
  invalid JSON, schema constraints, missing/duplicate case findings, domain
  validation, and credential rejection.
- Diagnostics persist fixed categories and bounded schema field/constraint names,
  without report contents, unexpected field values or parser exception messages.
  Operator traces retain completion reason and report character count, even after
  their ordinary detail budget is exhausted.
- A whole JSON Markdown fence can be removed before validation. The exact schema
  and domain/case-coverage checks still apply. No object is extracted from prose
  or tool output, no values are coerced, and no report field is discarded.
- Triage schema length/array limits match the existing domain validator limits.
- Failed provider executions retain a safe session ID and observed usage.
  Formatting failures do not authorize Gemini availability fallback.
- An explicit retry is allowed only for a failed OpenCode report in the review
  stage with no accepted findings/outcomes, patch, triage or publication request.
  A transaction locks the existing job, preserves selected cases and previous
  attempts, clears the expired lease and starts a fresh review budget. Concurrent
  retry requests cannot queue multiple attempts. Other retries remain blocked.

## Verification

- Worker tests: 131 passed.
- Backend repair tests: 209 passed, including PostgreSQL concurrency, history
  retention, eligibility rejection and old-lease rejection after retry.
- Backend typecheck, shared build, JavaScript syntax and diff checks passed.
- Rebuilt `testsaurus-repair-worker:report-candidate` and passed the account-free
  hardened two-slot sandbox/cancellation probe.
- Preserved the prior local image as
  `testsaurus-repair-worker:before-report-improvement-20261021`.
- Activated the candidate and explicitly retried job 2 through the service's
  validated retry method. Its first attempt remains saved; initial review does
  not authorize code edits or a PR.

## Live outcome

Job 2's second attempt completed successfully at 01:35 WIB on 21 October 2026
using one Cursor Composer 2.5 call through OpenCode. It saved 20 findings for 20
selected failures, with no excluded cases, patch, publication request or PR.
Status is `triaged`, ready for QA review. Gemini was not needed. The first failed
attempt remains in the history; job 3 was not retried.

This confirms the deployed path can produce and accept the real build's report.
It does not establish the original attempt's exact validation failure, which was
not recorded by the old handler.
