based on ai_chat_graph_plan.md

Execution Plan

Status legend:
- `COMPLETED`
- `PARTIAL`
- `PENDING`

  1. Lock Scope and Contract

  Status: `COMPLETED`

  - Freeze ai_chat_graph_plan.md into implementable milestones (M1–M4).
  - Define “done” checks per missing item (intent state, prompt bindings, guardrails,
    visualizer APIs).

  Completed now:
  - Milestone structure is in use as implementation reference.
  - Missing-item audit has been performed multiple times against codebase.
  - Canonical intent source locked to `ai_chat_graph_plan.md`; execution tracking is in `execution_plan.md`.
  - Completion gate locked to code + tests + docs updates.

  2. M1: Runtime and Routing Completion

  Status: `COMPLETED`

  - Add formal workflow adapter interfaces (chat, page:*) and enforce all
    test_case_generation entry paths through WorkflowRunService.
  - Add page-side runtime invocation endpoint usage (same request/response contract as
    chat).
  - Add zod/class-validator input-output schema validation per workflow in registry.

  Completed now:
  - `WorkflowRunService`, `WorkflowRegistryService`, `/workflows/run` and `/workflows/run/stream` implemented.
  - Chat `test_case_generation` route uses workflow runtime adapter flow.
  - Page generation calls `/workflows/run` via frontend `workflowsApi`.
  - Legacy page generation endpoints removed.
  - Runtime entrypoint validation + schema parsing added for `test_case_generation` and `jira_generation`.
  - Runtime entrypoint validation + strict schema parsing added for `coverage_analysis` and `automation_task`.
  - Concrete runtime execution paths implemented for `coverage_analysis` and `automation_task` (plan-only + confirmation guardrail).
  - Run/event/node execution persistence is in place (`workflow_runs`, `workflow_run_events`, `workflow_run_node_executions`).
  - Jira quality guardrail is executed in runtime for `jira_generation` and emitted as `guardrail` event.

  3. M2: Stateful Intent Controller

  Status: `PARTIAL`

  - Expand session state model with activeWorkflowRunId, pendingAction, intentHistory,
    lastStableIntent.
  - Implement switch policy engine:
      - auto-switch for safe
      - confirmation for risky/side_effect
      - hysteresis (switchThreshold, marginOverCurrent) + explicit override commands.
  - Keep assistant_help isolated in simple lane with read-only tools whitelist.

  Completed now:
  - LLM-backed hybrid intent classification is implemented with multilingual/typo-tolerant fallback heuristics.
  - `activeIntent`, `lastStableIntent`, `activeWorkflowRunId`, `pendingAction`, and `intentHistory` are persisted on `ai_chat_sessions`.
  - Intent policy engine is implemented with:
    - confidence hysteresis (`switchThreshold`, `marginOverCurrent`)
    - risky/side-effect switch confirmation (`pendingAction`)
    - explicit override command handling.
  - `assistant_help` lane now enforces read-only tool gating via allowed tool list in chat graph runtime.
  - Dedicated intent-controller tests added for Bahasa help, ambiguous stickiness, risky confirm, and override behavior.

  Remaining:
  - `activeWorkflowRunId` is persisted but not yet wired to workflow run lifecycle updates.
  - Additional integration-level chat tests are still needed for full switch-policy regression matrix.

  4. M3: Prompt Governance Upgrade

  Status: `PARTIAL`

  - Add DB models + migration:
      - workflow_definitions
      - workflow_nodes
      - workflow_edges
      - workflow_node_prompt_bindings
  - Implement node prompt resolver order:
      - node template ref
      - inherited base/core
      - workflow-scoped blocks
      - runtime interpolation
  - Add “where used” prompt-template lookup API.
  - Persist per-run prompt snapshot and expose replay metadata endpoint.

  Completed now:
  - Prompt snapshot captured per workflow run node execution.
  - `editing` prompt block selection path added for update/modify intents.

  Remaining:
  - DB models/migrations for workflow graph metadata + prompt bindings are not implemented.
  - Full resolver order and runtime interpolation are not implemented.
  - “Where used” API and replay metadata endpoint are not implemented.

  5. M4: Guardrails and Response Contract

  Status: `PARTIAL`

  - Standardize a single response envelope for simple/workflow lanes.
  - Add post-node/post-run normalizer with JSON-leak repair.
  - Add final policy gate for safety/PII + side-effect confirmation checks.
  - Emit guardrail events into workflow_run_events.

  Completed now:
  - Guardrail event emission exists in workflow runtime (`jira_generation` quality gate).

  Remaining:
  - Unified envelope standardization across simple/workflow lanes is not done.
  - JSON-leak repair/normalizer is not done.
  - Final policy gate (PII/safety/side-effect confirmation) is not done.

  6. M5: Visualizer MVP Backend + Frontend

  Status: `PENDING`

  - Backend APIs for workflow graph metadata and run inspector data (nodes, edges,
    bindings, events, node executions).
  - Frontend graph viewer:
      - node type/model policy/contracts
      - prompt-template reference display + deep link to prompt editor
      - run inspector timeline with node I/O and prompt version snapshot.

  7. M6: UX and Onboarding Alignment

  Status: `PENDING`

  - Update AI welcome copy to teach two lanes (Quick help vs Workflows).
  - Add examples mapped to exact intent labels to improve classifier reliability.

  8. M7: Test and Regression Matrix

  Status: `PARTIAL`

  - Add backend integration tests:
      - chat/page equivalence for test_case_generation
      - risky switch confirmation behavior
      - low-confidence stickiness/thrash prevention
      - prompt snapshot determinism across activation changes
      - guardrail envelope compliance
  - Add targeted frontend tests for panel flow and run inspector rendering.

  Completed now:
  - Backend workflow service tests cover:
    - chat/page equivalence for `test_case_generation`
    - invalid entrypoint rejection
    - `jira_generation` pass and guardrail block paths
  - Frontend API tests cover page generation routes via `/workflows/run`.

  Remaining:
  - Full switch-policy tests are missing.
  - Prompt determinism tests are missing.
  - Guardrail envelope compliance tests are missing.
  - Frontend panel/run-inspector coverage is missing.

  9. Delivery Order

  Status: `IN PROGRESS`

  - Week 1: M1 + M2
  - Week 2: M3
  - Week 3: M4 + M5 backend
  - Week 4: M5 frontend + M6 + M7
