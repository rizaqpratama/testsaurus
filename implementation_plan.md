# Implementation Plan: LangGraph Parent + Subgraph Architecture Correction

RequestFeedback: true
Source: `langgraph_parent_subgraph_architecture_correction_prompt.md`

## Goal
Refactor backend AI chat/workflow orchestration to restore architecture:
- Parent LangGraph routes intents and state
- `assistant_help` handled by LLM-powered read-only ReAct subgraph
- Specialized workflows delegated through workflow handlers (no business switch logic in runtime service)
- Graph-backed workflow handlers for `jira_generation` and `test_case_generation`
- Normalized envelope + guardrail consistently applied

## Current Gaps (validated in codebase)
1. `backend/src/workflows/workflow-run.service.ts` contains workflow business logic with `if (req.workflowType === ...)` branches.
2. `backend/src/ai-chat/ai-chat.service.ts` performs intent-based orchestration and special test-case-generation routing directly.
3. `assistant_help` currently runs through general chat graph tool allowlisting, not an explicit assistant-help subgraph boundary.
4. No workflow handler registry abstraction exists between runtime and workflow implementations.

## Scope Boundaries
In scope:
- Runtime shell + handler delegation
- Parent graph + assistant-help graph composition for chat routing path
- Graph-backed handlers for Jira and Test Case generation
- Deterministic handlers for coverage + automation extracted to dedicated files
- Tests for routing, LLM usage, handler delegation, and no raw catalog response

Out of scope:
- Sprint planner full implementation (will scaffold contract/registration only if needed)
- New infrastructure/services beyond backend code structure
- Frontend redesign

## Delivery Strategy
Implement in 3 controlled iterations to reduce break risk.

---

## Iteration 1: Slim Workflow Runtime + Handler Delegation

### Objective
Make `WorkflowRunService` a runtime shell only. Remove workflow business execution from runtime.

### New files
- `backend/src/workflows/workflow-execution-context.ts`
- `backend/src/workflows/workflow-handler.interface.ts`
- `backend/src/workflows/workflow-handler-registry.service.ts`
- `backend/src/workflows/handlers/test-case-generation.workflow.ts`
- `backend/src/workflows/handlers/jira-generation.workflow.ts`
- `backend/src/workflows/handlers/coverage-analysis.workflow.ts`
- `backend/src/workflows/handlers/automation-task.workflow.ts`

### Changed files
- `backend/src/workflows/workflow-run.service.ts`
- `backend/src/workflows/workflows.module.ts`
- `backend/src/workflows/workflow-run.service.spec.ts`

### Implementation notes
- `WorkflowRunService` responsibilities retained:
  - create run
  - validate schema/entrypoint
  - resolve prompt snapshot
  - emit/persist events
  - call handler by `workflowType`
  - apply final guardrail policy
  - persist result/error
- Remove business `if/switch` execution from runtime.
- Handlers own workflow-specific logic.
- Jira/Test Case handlers remain behavior-compatible initially (same service dependencies/output schema).

### Acceptance checks
- No workflow business branch in `WorkflowRunService`.
- Existing endpoints `/workflows/run` and `/workflows/run/stream` still pass existing tests.

---

## Iteration 2: Parent Chat Graph + Assistant Help Graph (LLM ReAct)

### Objective
Move intent routing logic into explicit parent graph composition and ensure `assistant_help` is LLM-powered subgraph.

### New files
- `backend/src/ai-chat/graph/parent-chat-graph.ts`
- `backend/src/ai-chat/graph/assistant-help.graph.ts`
- `backend/src/ai-chat/graph/assistant-help-tools.ts`
- `backend/src/ai-chat/graph/assistant-help-state.ts`

### Changed files
- `backend/src/ai-chat/graph/chat-graph.service.ts`
- `backend/src/ai-chat/ai-chat.service.ts`
- `backend/src/ai-chat/intent-controller.service.ts` (only where needed for shared decision contract)
- `backend/src/workflows/workflow-registry.service.ts` (if needed for assistant-help read-only metadata tools)

### Implementation notes
- Parent graph nodes:
  - classify intent
  - apply switch policy (confirm/auto/stay)
  - route to subgraph: `assistant_help` or workflow trigger path
- `assistant-help.graph.ts`:
  - ReAct loop with LLM + strictly allowlisted read-only tools
  - tool output fed back to model context, never direct raw final output
- Keep mutation requests routed away from assistant-help lane by intent classification/policy.
- Preserve existing UI event compatibility from `AiChatService` stream pipeline.

### Acceptance checks
- `Quick help: How do I use this page?` triggers LLM path and produces explanatory answer.
- `Explain Jira generation workflow` may use read-only tool but final is LLM summary, not raw JSON/catalog dump.
- `buatkan test case dari Jira ABC-123` routes to `jira_generation` workflow path, not assistant-help static response.

---

## Iteration 3: Graph-backed Jira + Test Case Workflow Handlers

### Objective
Introduce dedicated LangGraph implementations for multi-step workflows and invoke them via handlers.

### New files
- `backend/src/workflows/graphs/jira-generation.graph.ts`
- `backend/src/workflows/graphs/test-case-generation.graph.ts`

### Changed files
- `backend/src/workflows/handlers/jira-generation.workflow.ts`
- `backend/src/workflows/handlers/test-case-generation.workflow.ts`
- optional shared helper files for workflow graph state

### Implementation notes
- Jira graph stages:
  - fetch ticket
  - quality evaluation
  - decision block
  - generate proposals
  - validate output
- Test case graph stages:
  - build context
  - retrieve related cases
  - generate
  - validate
- Handler maps graph output to existing runtime contract schema.
- Event emissions remain persisted by runtime shell through handler callbacks.

### Acceptance checks
- Jira/Test-case workflow handlers invoke graph-backed execution.
- Runtime remains shell (no business logic regression).

---

## Test Plan

### Add/Update tests
- `backend/src/ai-chat/intent-controller.service.spec.ts`
- `backend/src/ai-chat/ai-chat.service.integration.spec.ts`
- new: `backend/src/ai-chat/graph/assistant-help.graph.spec.ts`
- new: `backend/src/workflows/workflow-handler-registry.service.spec.ts`
- update: `backend/src/workflows/workflow-run.service.spec.ts`
- new: handler specs under `backend/src/workflows/handlers/*.spec.ts`

### Required assertions
1. Assistant help enters LLM graph path and returns helpful text.
2. Assistant help can consume read-only metadata tools; final text is summarized.
3. Mutation request routes to workflow lane.
4. Workflow runtime delegates to handlers (no runtime business switch).
5. Final answers do not return raw workflow catalog/graph JSON.

## Risk Controls
- Keep API DTO/contracts unchanged during refactor.
- Maintain existing event shapes in stream response.
- Incremental commits by iteration to simplify rollback.

## Execution Order
1. Iteration 1 (runtime shell + handlers)
2. Iteration 2 (parent graph + assistant-help graph)
3. Iteration 3 (graph-backed jira/test-case handlers)

## Approval Gate
On approval, implementation begins with Iteration 1 only, with tests passing before moving to Iteration 2.
