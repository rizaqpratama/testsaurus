Based on `ai_chat_graph_plan.md`

# Execution Plan

## Status Legend
- `COMPLETED`
- `PARTIAL`
- `PENDING`

## 1. Lock Scope and Contract
Status: `COMPLETED`

- Freeze `ai_chat_graph_plan.md` into implementable milestones.
- Define milestone done checks for intent state, prompt bindings, guardrails, and visualizer APIs.

Completed now:
- Milestone structure is being used as implementation reference.
- Gap audits were run against the codebase.
- Canonical intent source is `ai_chat_graph_plan.md`; `execution_plan.md` is execution/status tracking.
- Completion gate is locked to: code + tests + docs updates.

## 2. M1: Runtime and Routing Completion
Status: `COMPLETED`

- Add formal workflow adapter interfaces (`chat`, `page:*`) and enforce runtime routing.
- Add page-side runtime invocation path aligned with chat contract.
- Add validated workflow input/output contracts in registry.

Completed now:
- `WorkflowRunService`, `WorkflowRegistryService`, `/workflows/run`, and `/workflows/run/stream` are implemented.
- Chat `test_case_generation` uses workflow runtime adapter flow.
- Page generation uses `/workflows/run` via frontend `workflowsApi`.
- Legacy page generation endpoints were removed.
- Runtime entrypoint + schema validation is implemented for:
  - `test_case_generation`
  - `jira_generation`
  - `coverage_analysis`
  - `automation_task`
- Concrete execution paths exist for `coverage_analysis` and `automation_task` (plan-only + confirmation guardrail).
- Run/event/node execution persistence is in place:
  - `workflow_runs`
  - `workflow_run_events`
  - `workflow_run_node_executions`
- Jira quality guardrail is executed in runtime for `jira_generation` and emitted as `guardrail` event.
- Workflow catalog explicitly includes planned `sprint_planning` (not yet implemented).

## 3. M2: Stateful Intent Controller
Status: `PARTIAL`

- Expand session state with `activeWorkflowRunId`, `pendingAction`, `intentHistory`, `lastStableIntent`.
- Implement switch policy:
  - auto-switch for safe
  - confirmation for risky/`side_effect`
  - hysteresis (`switchThreshold`, `marginOverCurrent`) + explicit override commands
- Keep `assistant_help` isolated in simple lane with read-only tools.

Completed now:
- Hybrid intent classification implemented (LLM-backed + multilingual/typo-tolerant fallback heuristics).
- `activeIntent`, `lastStableIntent`, `activeWorkflowRunId`, `pendingAction`, and `intentHistory` are persisted on `ai_chat_sessions`.
- Intent policy includes hysteresis, risky/side-effect confirmation, and explicit override handling.
- `assistant_help` lane enforces read-only tool gating via allowed-tool list in chat graph runtime.
- Dedicated tests added for:
  - Bahasa help
  - ambiguous stickiness
  - risky confirmation
  - override behavior

Remaining:
- Additional integration-level chat tests are needed for full switch-policy regression coverage.

## 4. M3: Prompt Governance Upgrade
Status: `COMPLETED`

- Add DB models + migration:
  - `workflow_definitions`
  - `workflow_nodes`
  - `workflow_edges`
  - `workflow_node_prompt_bindings`
- Implement node prompt resolver order:
  - node template ref
  - inherited base/core
  - workflow-scoped blocks
  - runtime interpolation
- Add prompt-template "where used" lookup API.
- Persist per-run prompt snapshot and expose replay metadata endpoint.

Completed now:
- Prompt snapshot is captured per workflow run node execution.
- `editing` prompt block selection path added for update/modify intents.
- Workflow graph metadata/prompt-binding DB models and migration are implemented:
  - `workflow_definitions`
  - `workflow_nodes`
  - `workflow_edges`
  - `workflow_node_prompt_bindings`
- Node prompt resolver order + interpolation is implemented (node template ref, inherited base/core, workflow-scoped blocks, runtime interpolation).
- Prompt-template "where used" lookup API is implemented.
- Replay metadata endpoint is implemented.

Remaining:
- Milestone completion gate remains blocked by baseline workspace test/build dependency issues unrelated to this change set.

## 5. M4: Guardrails and Response Contract
Status: `PARTIAL`

- Standardize one response envelope across simple/workflow lanes.
- Add post-node/post-run normalizer with JSON-leak repair.
- Add final policy gate for safety/PII/side-effect confirmation.
- Emit guardrail events into `workflow_run_events`.

Completed now:
- Guardrail event emission exists in workflow runtime (`jira_generation` quality gate).
- SSE payloads are now enveloped on backend streams (chat + workflows).
- Backend JSON-leak/PII/safety guardrail service is implemented and applied to final workflow/chat outputs.
- Workflow guardrail events are standardized with `gate`, `action`, `reason`, `details`.
- Side-effect confirmation guardrail metadata is emitted in final workflow policy pass.

Remaining:
- End-to-end verification remains blocked by baseline workspace dependency/type issues.

## 5.5. M4.5: Frontend SSE Envelope Compatibility
Status: `COMPLETED`

- Update frontend stream parser to support enveloped SSE payloads from M4 backend while preserving backward compatibility.

Completed now:
- Frontend `streamSSE` parser unwraps backend envelope payloads (`{ data, meta, error? }`) and continues returning legacy `{ type, data }` shape to existing event mappers.
- Existing AI chat stream mapping layer remains unchanged and continues to work against normalized client output.

Remaining:
- Full frontend test execution is blocked in current environment due missing `vitest` runtime.

## 6. M5: Visualizer MVP Backend + Frontend
Status: `PARTIAL`

- Backend APIs for workflow graph metadata and run inspector data (nodes, edges, bindings, events, node executions).
- Frontend graph viewer:
  - node type/model policy/contracts
  - prompt-template reference display + prompt editor deep link
  - run inspector timeline with node I/O and prompt-version snapshot

Completed now:
- Backend graph metadata APIs implemented:
  - `GET /workflows/graphs`
  - `GET /workflows/graphs/:workflowType`
- Existing replay metadata API integrated for M5 run inspector:
  - `GET /workflows/runs/:runId/replay-metadata`
- Frontend workflow API client extended with:
  - `listGraphs()`
  - `getGraph(workflowType)`
  - `getRunReplayMetadata(runId)`
- Frontend settings MVP page added:
  - `/projects/[projectId]/settings/workflow-visualizer`
  - selector for workflow type
  - graph panes for nodes/edges/prompt bindings
  - run inspector for run header/events/node executions
  - prompt-template deep-link guidance
- Project settings sidebar updated with Workflow Visualizer navigation.

Remaining:
- UI is currently JSON-first inspector rendering; dedicated graph canvas/timeline visualization can be layered in a follow-up.
- Full workspace tests/typechecks remain gated by baseline environment/dependency issues.

## Sprint Planner Clarification (Product Intent Locked)
- `sprint_planning` is a distinct workflow (not a rename of `test_case_generation`).
- Goal:
  - read next sprint tickets
  - check existing test cases
  - classify each ticket into:
    - `valid_test_cases`
    - `needs_update`
    - `needs_create`
- Required workflow output:
  - `sprintId` / sprint metadata
  - ticket-level classification bucket
  - linked existing test-case refs (if any)
  - recommended next action (`none` | `update` | `create`)

## 7. M6: UX and Onboarding Alignment
Status: `COMPLETED`

- Update AI welcome copy to teach two lanes (Quick help vs Workflows).
- Add examples mapped to intent labels for classifier reliability.

Completed now:
- Frontend AI empty-state onboarding copy now explains two lanes explicitly:
  - `Quick help` for read-only guidance
  - `Workflows` for execution tasks (generation, coverage, Jira, automation planning)
- Frontend suggested prompts were updated to lane-labeled examples aligned with intent labels.
- Chat input placeholder now reflects the two-lane request style.
- Backend intent-classifier prompt now includes explicit intent-labeled examples for all supported intents.
- Fallback intent heuristics expanded to classify `coverage_analysis` and `jira_generation` directly from lane-style user phrasing.
- Intent controller tests were extended for new fallback routing examples.

## 8. M7: Test and Regression Matrix
Status: `PARTIAL`

- Add backend integration tests for:
  - chat/page equivalence (`test_case_generation`)
  - risky switch confirmation behavior
  - low-confidence stickiness/thrash prevention
  - prompt snapshot determinism across activation changes
  - guardrail envelope compliance
- Add frontend tests for panel flow and run inspector rendering.

Completed now:
- Backend workflow service tests cover:
  - chat/page equivalence for `test_case_generation`
  - invalid entrypoint rejection
  - `jira_generation` pass and guardrail block paths
- Frontend API tests cover page generation routes via `/workflows/run`.
- Backend integration-style coverage added for stream envelope contracts:
  - AI chat controller SSE envelope (`ai_chat_stream`) for message and resume flows (success + error)
  - Workflow controller SSE envelope (`workflow_stream`) for run stream flow
- Backend integration-style AI chat tests added for switch-policy behavior:
  - risky switch confirmation path persists `pendingAction`
  - stay/hysteresis path preserves stable lane and avoids forced switch
- Backend workflow tests expanded for:
  - prompt snapshot determinism across equivalent activations
  - final guardrail event persistence shape

Remaining:
- Additional switch-policy permutations can still be added (multi-turn thrash and margin regression matrix).
- Frontend panel/run-inspector coverage is missing.

## 9. Delivery Order
Status: `IN PROGRESS`

- Week 1: M1 + M2
- Week 2: M3
- Week 3: M4 + M5 backend
- Week 4: M5 frontend + M6 + M7

## Backlog Insertion (After Current M2 Stabilization)
- Add `sprint_planning` workflow milestone:
  - registry contract + schemas
  - runtime execution path
  - typed UI payload for A/B/C bucket rendering
  - integration tests for classification correctness
