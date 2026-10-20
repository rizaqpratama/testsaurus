# Repair diagnostics in worker logs only

RequestFeedback = false

Status: approved by the user's request to log diagnostics and remove the frontend viewer.

## Changes

- Remove the Repair Lab trace viewer/client, trace read/write endpoints and DTO,
  persistence methods and obsolete tests. Keep stripping historical debugTrace
  metadata from ordinary attempt responses; do not delete saved user data.
- Move trace diagnostics from shared/backend storage contracts into a worker-only
  module. Under REPAIR_DEBUG=true, emit bounded structured JSON lines prefixed by
  repair ID, with attempt, call, phase/group, timestamp, prompt chunks, evidence
  references, tool names/status, requested/confirmed model and final explanation.
- Redact known secrets and common credential/header/token/URL formats before
  truncation. Exclude image bytes, raw tool arguments/results, diffs, command
  output and intermediate/private assistant messages. No extra model calls.
- Bound capture to six calls, 60 tool events per call, 16k prompt and 6k explanation
  characters, plus a 128KB per-attempt log budget. Emit explicit omission notices;
  completion metadata and existing lifecycle logs continue after the budget.
- Verify opt-in behavior, redaction, chunk correlation, log budgets and write
  failures with synthetic data. Run affected backend/frontend suites and
  typechecks/builds, browser-check removal, update docs/graph, then rebuild the
  local worker only when no repairs are queued/running.

## Trade-offs

Docker controls log retention. Existing jobs cannot be retroactively logged.
Prompt chunks are redacted and may be truncated, so they are diagnostics rather
than an exact replay. No database migration or frontend debug permissions needed.

## Verification — 20 October 2026

Status: implemented, verified, and deployed to the idle local worker.

- 27 worker/runner tests passed: opt-in capture, credential redaction, escaped
  chunk reconstruction/correlation, evidence/call/tool limits, byte budget,
  completion after truncation, and logging failures.
- 56 backend service/controller tests and 15 frontend detail tests passed.
  A regression preserves historical trace privacy in ordinary report responses.
- Backend/frontend typechecks, shared/backend builds, worker syntax and
  whitespace checks passed.
- Live browser verification of Build 12 / job 21 confirms the trace panel is
  absent. The removed trace endpoint returns HTTP 404. Screenshot saved at
  /tmp/testsaurus-log-only-report.png.
- Confirmed no queued/running jobs before rebuilding/recreating the local worker.
  Archived previous worker stdout to owner-only
  /tmp/testsaurus-repair-worker-before-log-only.log before container recreation.
- Worker startup preflight passed with Composer 2.5/API-key auth/debug enabled.
  A synthetic module smoke test in the container emitted correlated start,
  evidence_summary, prompt, complete and explanation events without a model call.
- Refreshed graphify AST output. No paid investigation, PR, or stored trace data
  was created/deleted. The user approved commit and push to
  codex/codex-cli-repair-agent-design on 20 October 2026.
