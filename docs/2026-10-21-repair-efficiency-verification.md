# Repair triage efficiency — implementation and verification

Implemented on `codex/codex-cli-repair-agent-design`, preserving the existing
working-tree changes. During implementation, no commit, worker replacement,
restart, or deployment was performed. The 20-case selection limit and five-case model-response batches remain.

## Changes

- Normalize native OpenCode cache and reasoning counters; deduplicate identified
  requests and executions. Persist numeric per-execution diagnostics independently
  of bounded trace details.
- Freeze selected redacted evidence in checksum-verified immutable objects with
  lease-fenced pointer publication. Scope fingerprints include baseline, execution,
  saved case snapshots, workflow/plan and the evidence/prompt/schema contract.
- Reserve text-loading budgets across cases and attachments. Keep full loaded
  redacted case/history/text files available while putting excerpts and duplicate
  references in prompts. Keep image masking separate from text evidence.
- Bound investigation steps, tool calls and textual tool output. Reserve final
  structured output for custom providers; keep exact case coverage and repair gates.
  Make DeepSeek thinking effort explicit while retaining the high-effort baseline.
- Reuse non-repair findings only when every batch fingerprint still matches.
  Revalidate every original repair candidate using full prior findings. Any changed
  scope invalidates reuse across the build. Reuse records origin without charging
  historical usage again.
- Run up to two read-only triage batches in independent workspaces. Persist results
  out of order and make exact replays idempotent. Isolate fallback selection per
  batch and cancel all active process trees on lease loss. Keep cumulative patch
  preparation sequential and preserve automatic-recovery time budgets.

## Verification

All phases were implemented before starting tests.

- Worker suite: 178 tests passed, including overlapping triage, durable sibling
  completion after failure, resumed work, request deduplication, final-output
  budgets and cancellation of concurrent resistant subprocesses.
- Backend repair suite: 247 tests passed, including PostgreSQL isolated-schema
  tests for concurrent checkpoints, duplicate replay, expired leases, recovery,
  capability fencing and existing publication/triage authorization.
- Final conservative-invalidation regression: 13 tests passed.
- Final PostgreSQL recovery/capability regression: 24 tests passed, including
  legacy migration without accidentally enabling unsupported optimization semantics.
- Shared build and backend/frontend/shared typechecks passed.
- The root typecheck reached MCP server compilation and exhausted Node's default
  heap. Larger-heap/Node 24 retries were stopped after sustained resource pressure;
  MCP typechecking remains unverified. MCP source and dependencies were unchanged.
- Candidate Docker image built without replacing the running container.
- Candidate whole-process filesystem, credential/network boundary and cancellation
  isolation probe passed with network disabled and synthetic configuration.
- Offline pinned-CLI integration passed with a synthetic provider, real read tool,
  managed output-budget plugin and strict final JSON. Two requests reported 200
  inclusive input / 180 cached / 10 output tokens, including 4 reasoning tokens;
  diagnostics recorded two requests and one tool call. No provider account was used.
- JavaScript syntax and whitespace checks passed; `graphify update .` completed.

The repair-10-shaped regression retains all 20 findings and schedules only the
four initially repair-eligible cases for revalidation. Contradictory reassessment
can still withdraw all four permissions and prevent patch preparation. The large
network-log fixture keeps complete loaded text in files while reducing its prompt
representation to under 4,000 characters.

These deterministic checks establish accounting, scheduling and safety behavior.
They do not measure real-model speed or decision quality on repair 10. No live QA
scenarios, workflows, PR publication, or production repair jobs were started.


## Activation after operator approval

At 17:28 WIB on 21 October 2026, repair 11 was cancelled at the operator's explicit
request. The job lease was revoked, its active execution was marked interrupted,
and its saved checkpoints/results and attempt history were retained. No other
repair or publication jobs were active at cutover.

The backend was rebuilt and started on Node 24.22.0. Health and authenticated worker
capability checks passed, including `repairOptimizationVersion: 1`.

At 17:30 WIB the tested candidate image was activated in the existing Compose
service with the existing work volume and credentials retained:

- Active image: `sha256:cd5644575aade55024882adefce7066e5b22cbabdfe7d826f7b8b2a0b16be0a3`.
- Both worker slots passed startup and reported ready; zero container restarts.
- Read-only triage concurrency: two; pool-wide OpenCode and DeepSeek limits: two.
- Existing configured provider order retained: OpenCode free, direct DeepSeek,
  then Gemini availability fallback.
- Previous worker image retained as `testsaurus-repair-worker:pre-bounded-triage-20261021`.
- Backend build and private worker configuration rollback copies retained outside
  the repository; the private configuration remains mode 600.

No repair was automatically retried or E2E build dispatched during activation.
A fresh E2E build can create a new optimized repair investigation.
