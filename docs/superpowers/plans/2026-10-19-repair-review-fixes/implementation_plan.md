# Repair usage and local ingest review fixes

RequestFeedback = false

Status: implemented and verified locally; approved by the user's “Let's fix this findings”.

## Changes

- Preserve unknown model identity across merged usage batches; keep overflowing
  aggregate counters unavailable instead of persisting rounded totals or
  interrupting otherwise valid repairs.
- Derive Cursor pricing provenance from terminal accounting even when attempt
  metadata is absent. Keep historical Codex estimates intact.
- Show requested models when measurements are unavailable, without treating a
  requested model as a confirmed or billable model.
- Add an optional, validated executionId to the existing ingest API. Explicit
  targets must belong to the run and take precedence over implicit GitHub/current
  routing. Existing callers without this field keep their current behavior.
- Resolve report input before creating any execution. Capture the created
  execution directly from its response, pin upload/status/repair calls to that
  execution, and document read_test_runs alongside write/execute scopes.

## Files

Modify shared usage documentation; backend repair usage aggregation and tests; frontend usage estimation,
usage panel, and tests; test-run ingest DTO/service/API documentation and tests;
scripts/manual-ingest.mjs. Add scripts/manual-ingest.test.mjs for isolated CLI
regressions. Record verification here and in task.md. Refresh graphify output.

## Verification and trade-offs

Use fake HTTP and temporary reports to exercise missing inputs, download failures,
concurrent current-execution changes, and manual repair targeting without real
jobs or credentials. Cover explicit-target routing and foreign/missing execution
rejection in backend tests, plus unknown-model/source and counter overflow cases.
Run focused worker/backend/frontend tests and affected workspace typechecks.

The API extension is needed to pin ingest atomically to an execution; checking
the current execution only in the script would leave a race. No database schema,
pricing-rate, authentication, deployment, or PR publishing changes are required.

## Verification results — 19 October 2026

- Node 24.22.0: nine isolated CLI tests passed (input errors, download failure and
  cleanup, concurrent builds in both creation modes, status, and documented scopes).
- Backend: five focused suites passed (172 tests), then test-run service/DTO and
  repair service suites passed (189 tests, overlapping the first run) after adding
  the same-target idempotent replay regression. Covers wrong/foreign targets,
  preserved legacy routing, creation-response races, and usage overflow/model identity.
- Frontend: 20 usage estimation/panel tests passed, including historical estimates,
  source-only Cursor records, and requested-model availability labels.
- Worker: 33 Cursor usage/event/runner tests passed.
- Backend, frontend, and shared workspace typechecks passed. Script syntax and
  git diff whitespace checks passed.
- Refreshed the knowledge graph with `graphify update .` (AST-only, no LLM).
- All ingest probes used a fake loopback HTTP server, synthetic credentials,
  and temporary files. No real builds, repair jobs, PRs, or deployments were made.

Deploy/restart the updated backend before using the pinned-execution script;
older APIs do not support the new optional executionId ingest field.
