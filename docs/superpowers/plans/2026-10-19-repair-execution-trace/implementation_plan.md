# Redacted repair execution trace

Superseded by the user-approved log-only diagnostics plan on 20 October 2026.

RequestFeedback = false

Status: implemented and verified locally; approved by the user’s “Yes let’s do it”.

## Purpose and scope

Help QA distinguish prompt, evidence-selection, and model-judgment problems.
When REPAIR_DEBUG=true, record a bounded preview of the actual assembled input,
selected evidence IDs/names, tool names/status, timestamps, requested/confirmed
model, exit status, and the final structured explanation (not private reasoning).
Capture applies to future calls only and does not change repair or PR eligibility.

## Implementation

- Add shared trace types and redaction/bounds helpers. Redact known worker secrets,
  credentials/headers, JWTs and URL credentials/queries before truncation; never
  retain tool arguments/results, image bytes, raw transcripts, or shell output.
- Collect up to six invocations per attempt, with at most 60 tool events per call,
  16k prompt characters and 6k final explanation characters. Mark truncation and
  omitted calls. Keep the trace outside the agent workspace.
- Save debugTrace under existing attempt runtimeMetadata JSON with no migration.
  Add worker-token/lease-fenced updates and a run-scoped read endpoint requiring
  WRITE_TEST_RUNS. Strip trace payloads from ordinary job/attempt responses.
- Add a collapsed Execution trace section with explicit load/refresh, preview,
  selected evidence, tool activity, and final explanation. Reuse RepairDisclosure,
  Button, and Alert; follow DESIGN.md. Restrict the UI using canManage.
- Add worker redaction/opt-in/bounds and runner tests, backend authorization,
  stale-lease/scoping/projection tests, and frontend permission/loading/error tests.
  Run targeted suites and affected typechecks/builds; refresh graphify.
- Update the worker runbook. Deploy the worker locally only when idle; never
  interrupt a running repair or queue a new paid investigation merely to test it.

## Trade-offs

The preview can be truncated and redacted, so it is not a byte-for-byte replay.
Trace persistence is best effort and cannot turn a successful repair into failure.
Only start/end snapshots are persisted; tools appear when the call completes.
Existing normal Docker logs remain concise. Saved traces share attempt retention.

## Verification — 20 October 2026

- Worker/runner/event/activity tests: 42 passed, including redaction before
  truncation, opt-in capture, limits, credential-shaped tool names, the actual
  assembled prompt and a failed optional observer.
- Backend service/controller tests: 62 passed. The trace route requires write
  scope; normal reports exclude traces. Invalid inputs and expired/replaced
  leases cannot update attempt diagnostics.
- Isolated PostgreSQL integration suite: 16 passed. Verified JSON persistence,
  runtime metadata preservation, scoped reads and expired-lease rejection. No
  real PR or external publication was made by these tests.
- Frontend trace/detail tests: 19 passed, covering lazy loading, permissions,
  missing historical capture, truncation, refresh, errors and pending requests.
- Backend/frontend typechecks, shared/backend builds, worker syntax and whitespace
  checks passed. Fixed the case-sensitive Alert import after browser verification.
- Verified the live authenticated Build 10 report: the collapsed Execution trace
  loads through the restricted endpoint and accurately reports no historical
  capture. Screenshot: /tmp/testsaurus-execution-trace.png.
- Rebuilt and recreated the local worker only after confirming no active jobs.
  Cursor startup preflight passed with Composer 2.5, API-key auth and debug enabled.
  Verified the new trace module loads in the running container using synthetic
  input only. No extra paid investigation was queued.
- Refreshed the AST-only graph. The user approved committing and pushing these
  changes to the current branch on 20 October 2026.
