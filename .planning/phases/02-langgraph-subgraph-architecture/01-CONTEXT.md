# LangGraph Subgraph Architecture — Phase 01 Context

## Problem Statement

The current AI chat infrastructure has:
- 5 separate LangGraph graphs (chat agent, assistant-help, generation, jira-generation, test-case-generation)
- 1 trivial "parent" router that wraps `IntentControllerService.decide()` in a LangGraph graph for no benefit
- In-memory caches for pending proposals/Jira quality that are lost on server restart
- Dual Jira quality check implementations (tool vs workflow handler)
- Same intent routing done via if/else in 1269-line `AiChatService`
- Workflow graphs with stub nodes (retrieve_relevant_cases always returns 0, validate_gherkin is a no-op)
- JSON-in-string side-effect antipattern bypassing LangGraph state channels

## Architecture Decision

Replace the multi-graph + if/else routing approach with a **single parent graph using LangGraph subgraphs**:
- Parent graph routes intent → subgraph invocation
- Each pipeline (Jira, Coverage) is its own compiled subgraph with isolated state
- Chat agent is a subgraph (the existing agent loop)
- Subgraphs are reusable outside the chat interface (API endpoints, scheduled jobs)
- Interrupts propagate from subgraphs through the parent graph
- All state is checkpointed via PostgresSaver — no in-memory caches

## Intent Mapping

| Old Intent | New Lane | Handler |
|---|---|---|
| `assistant_help` | `chat` | Chat agent subgraph (all 21 tools) |
| `chat` (default) | `chat` | Chat agent subgraph |
| `test_case_generation` | `jira_pipeline` | Jira pipeline subgraph |
| `jira_generation` | `jira_pipeline` | Jira pipeline subgraph |
| `coverage_analysis` | `coverage_pipeline` | Coverage pipeline subgraph |
| `automation_task` | `automation_task` | Placeholder node (static text) |

## Graph Topology

```
START → classify_intent
  │
  ├── chat → chat_agent subgraph (agent loop, 21 tools)
  ├── jira_pipeline → jira_pipeline subgraph
  │     fetch_jira → check_jira_quality ─┬─ quality_passed → fetch_related
  │                                        └─ quality_blocked → ask_clarification (interrupt)
  │     → apply_profile → generate_gherkin → propose_cases (interrupt)
  │       ├── approved → write_cases → END
  │       ├── rejected → END
  │       └── revise → generate_gherkin (max 3)
  ├── coverage_pipeline → coverage_pipeline subgraph
  │     infer_scope → fetch_coverage → summarize_coverage → END
  └── automation_task → placeholder_response → END
```

## Coverage Pipeline Detail

`infer_scope` uses BOTH embedding similarity on folder names AND LLM classification to map a user's feature question to a folder/scope.

## Key Constraints

- `propose_cases` revision loop: max 3 rounds
- Automation placeholder: static text response, no LLM
- SSE events: migrate frontend from panel-specific events to typed interrupt events
- Subgraphs use per-invocation checkpointing (inherit parent's PostgresSaver)
- Each subgraph can be invoked independently via `compiledSubgraph.invoke()` outside the chat context

## Files to Delete (Phase 6)

- `ai-chat/graph/parent-chat-graph.ts`
- `ai-chat/graph/parent-chat-graph.service.ts`
- `ai-chat/graph/assistant-help.graph.ts`
- `ai-chat/graph/assistant-help-graph.service.ts`
- `ai-chat/graph/assistant-help-state.ts`
- `ai-chat/graph/assistant-help-tools.ts`
- `ai-generation/graph/generation-graph.ts`
- `ai-generation/graph/generation-state.ts`
- `workflows/graphs/jira-generation.graph.ts`
- `workflows/graphs/test-case-generation.graph.ts`
- `workflows/handlers/` (all 4 handlers)
- `workflows/workflow-handler.interface.ts`
- `workflows/workflow-handler-registry.service.ts`
- `workflows/workflow-registry.service.ts`
- `workflows/workflow-run.service.ts`
- `workflows/workflows.controller.ts`
- `workflows/entities/` (all 5 entities)
- `workflows/dto/workflow-run.dto.ts`

## Integration Points

- `AiChatController.streamMessage()` → yields SSE events from `parentGraph.stream()`
- `AiChatController.resumeSession()` → `parentGraph.stream(new Command({ resume: decision }))`
- `AiChatModule` → provides all new services, removes `WorkflowsModule` dependency
- Intent classifier labels change: remove `test_case_generation`, `jira_generation`, `assistant_help`; add `jira_pipeline`, `coverage_pipeline`