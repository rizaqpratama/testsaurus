### AI Workflow Platform Plan: Unified LangGraph Runtime + Visual Prompt-
  Orchestrated Workflows

  ### Summary
  Build a unified workflow platform where chat and page actions invoke the same
  LangGraph subgraphs through one runtime API, with explicit intent routing for
  simple vs complex tasks.
  Extend the current Prompt module into node-scoped, versioned prompt governance
  integrated with a workflow visualizer.
  Adopt deterministic execution: prompt/template activation affects new runs only;
  each run snapshots resolved node prompts for audit/replay.

  ### Implementation Changes
  1. Unified Workflow Runtime
  - Add `WorkflowRunService` as the canonical execution layer for all custom
  workflows.
  - Route both chat and page entrypoints into this service via adapters, not direct
  graph calls.
  - Support execution modes:
    - Sync result (default)
    - Optional SSE stream for chat-style progress
  - Add idempotency support for side-effect workflows using `workflowType +
  entrypoint + idempotencyKey`.

  2. Workflow Registry
  - Introduce a registry that defines each workflow:
    - `workflowType`
    - compiled subgraph factory
    - input/output schemas
    - entry adapters (`chat`, `page:*`)
    - risk profile (`safe`, `risky`, `side_effect`)
    - default prompt block set / node prompt bindings
  - Initial workflow migration target: `test_case_generation`.
  - Planned next workflows: `jira_generation`, `coverage_analysis`,
  `automation_task`.

  3. Intent Controller for Continuous Chat
  - Replace keyword-only branching with stateful intent control:
    - classifier output: `intent`, `mode(simple|workflow)`, `confidence`,
  `riskLevel`, `switchType`
    - session state: `activeIntent`, `activeWorkflowRunId`, `pendingAction`,
  `intentHistory`, `lastStableIntent`
  - Switch policy:
    - auto-switch for safe intents
    - confirmation required for risky/side-effect switches
  - Add anti-thrashing hysteresis (`switchThreshold`, `marginOverCurrent`) and
  explicit-user-override rule.
  - Keep simple help in simple lane (`assistant_help`) with read-only tools only.

  4. Simple Chat Lane (Non-workflow)
  - Define `assistant_help` intent for:
    - page usage guidance
    - test case explanation
    - QA concept explanation
  - Pipeline: classify -> load scoped context -> answer -> normalize/guardrail ->
  envelope.
  - Use lightweight retrieval tools only; block destructive and heavy workflow tools.

  5. Prompt System Evolution
  - Keep existing prompt versioning module and block model, extend to node-aware
  usage.
  - Introduce `PromptTemplate` references for LLM graph nodes (template reference
  only, no inline node prompt editing).
  - Node prompt resolution order:
    - node template reference
    - inherited base/core blocks
    - workflow-scoped blocks
    - runtime variable interpolation
  - Current `editing` block gap: add explicit selection path so test-case update
  flows can apply approval-aware editing guidance.

  6. Workflow Visualizer
  - Build graph editor/viewer with node metadata and runtime bindings:
    - node type (`llm`, `tool`, `router`, `guard`)
    - model policy
    - prompt template reference
    - input/output contract
  - Prompt editing UX:
    - LLM node links to Prompt module editor
    - no inline prompt text editing in visualizer
  - Provide run inspector:
    - per-node execution timeline
    - resolved prompt version
    - input/output/event trace
    - guardrail outcomes.

  7. Guardrails and Output Contract
  - Standardize response envelope across simple/workflow lanes.
  - Add post-node/post-run normalization and JSON leak guardrail.
  - Add policy gate before final envelope for safety/PII and side-effect confirmation
  checks.

  8. Welcome Message and UX Alignment
  - Update welcome message to explicitly teach two lanes:
    - Quick help
    - Workflows
  - Ensure examples map 1:1 to intent labels for classifier reliability.

  ### Public APIs / Interfaces / Types
  - New shared enums/types:
    - `WorkflowType`
    - `WorkflowEntrypoint`
    - `IntentType`
    - `RiskLevel`
    - `WorkflowRunRequest<TInput>`
    - `WorkflowRunResult<TResult>`
    - `WorkflowRunEvent`
    - `ResolvedPromptSnapshot`
  - Backend endpoints:
    - `POST /api/v1/workflows/run` (sync)
    - `POST /api/v1/workflows/run/stream` (SSE)
  - Chat internal contract:
    - chat message handling invokes intent controller first
    - workflow intents delegate to `WorkflowRunService`
    - simple intents stay in simple lane
  - Prompt module additions:
    - template usage mapping to workflow nodes
    - activation semantics: new runs only
    - “where used” lookup for governance.

  ### Data Model Additions
  - `workflow_definitions` (workflow metadata)
  - `workflow_nodes` (node metadata + type + contracts)
  - `workflow_edges` (graph structure metadata for visualizer)
  - `workflow_node_prompt_bindings` (node -> prompt template ref)
  - `workflow_runs` (run header, entrypoint, status, idempotency key)
  - `workflow_run_events` (typed timeline events)
  - `workflow_run_node_executions` (per-node execution record, resolved prompt
  snapshot, model metadata, latency, outcome)

  ### Testing and Acceptance Criteria
  1. Runtime + Routing
  - Chat and page invocation of test-case-generation produce equivalent domain
  results for equivalent inputs.
  - Safe intent switches auto-route; risky switches require explicit confirmation.
  - Low-confidence intent respects stickiness and avoids route thrash.

  2. Prompt Governance
  - Node template binding resolves correctly with inheritance and variables.
  - Activation updates affect only new runs; in-flight runs keep original snapshot.
  - Replay of historical run reproduces prompt versions used at execution time.

  3. Visualizer + Traceability
  - Visualizer renders registered workflows and node metadata accurately.
  - LLM node edit action deep-links to prompt template editor.
  - Run inspector shows prompt version, node I/O trace, and guardrail events.

  4. Guardrails + Envelopes
  - Raw JSON leakage detection/repair works for both simple and workflow paths.
  - Final response envelope validates schema across all paths.

  5. Regression
  - Existing AI chat flows remain functional:
    - search/explain
    - generation from AC/Jira
    - refinement
    - approval-interrupt flows
  - PromptComposer includes `editing` block for update/modify test-case intents.

  ### Delivery Phases
  1. Foundation
  - Add workflow runtime service, registry scaffolding, shared contracts, and run/
  event persistence.
  2. Intent and Routing
  - Implement stateful intent controller with switch policy/hysteresis and simple
  lane separation.
  3. First Workflow Unification
  - Migrate test-case generation path (chat + page) to shared runtime.
  4. Prompt Governance Upgrade
  - Add node prompt template bindings, resolution engine, new-runs-only activation
  behavior, snapshot persistence.
  5. Visualizer MVP
  - Graph viewer, node metadata panel, prompt-template linkage, run inspector.
  6. Hardening
  - Guardrails, idempotency, observability dashboards, regression and contract tests.

  ### Assumptions and Defaults
  - LangGraph remains the orchestration backbone.
  - One canonical backend runtime API is the only workflow entry for all channels.
  - Default execution mode is sync; streaming is optional.
  - Switch policy is “confirm on risky switch.”
  - Visualizer prompt editing is template-reference-based only.
  - Prompt activation scope is new runs only.
  - Initial unified workflow is test case generation, then Jira/coverage/automation
  follow the same pattern.
