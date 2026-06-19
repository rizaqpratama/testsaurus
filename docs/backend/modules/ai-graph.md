# AI Graph Architecture

**Scope**: LangGraph-based AI orchestration for chat and test-generation flows  
**Primary paths**: `backend/src/ai-chat/graph/`, `backend/src/ai-generation/graph/`  
**Main services**: `AiChatService`, `ChatGraphService`, `AiGenerationService`

---

## Overview

The backend currently uses two graph pipelines:

1. **Chat Graph** (`ai-chat/graph/*`)
- Handles streaming assistant replies.
- Invokes structured tools for test-case operations, knowledge search, Jira fetch, folder ops, and proposal generation/refinement.
- Supports interrupt/resume for human approval workflows.

2. **Generation Graph** (`ai-generation/graph/*`)
- Generates/refines proposed Gherkin test cases from AC text.
- Retrieves context from embeddings and product knowledge.
- Validates and repairs Gherkin before returning proposals.

Both flows are model-gated by `GOOGLE_API_KEY` and rely on existing module services for business actions.

---

## Architecture diagrams

### Unified AI graph orchestration (chat + generation)

```mermaid
flowchart LR
  CHAT_API[AiChatService] --> CHAT_GRAPH[ChatGraphService]
  CHAT_GRAPH --> CALL_MODEL[call_model]
  CALL_MODEL -->|tool calls present| RUN_TOOLS[run_tools]
  RUN_TOOLS --> CALL_MODEL
  CALL_MODEL -->|no tool calls| CHAT_DONE[done payload + persist assistant message]

  RUN_TOOLS --> TOOLS[chat-tools.ts]
  TOOLS --> DOMAIN[TestCases/Folders/Jira/Knowledge/Generation services]
  CHAT_GRAPH --> CHECKPOINT[(PostgresSaver or MemorySaver)]

  GEN_API[AiGenerationService] --> FETCH_CTX[fetch_context]
  FETCH_CTX --> GEN_NODE[generate]
  GEN_NODE --> VALIDATE[validate_and_repair]
  VALIDATE --> SIMILARITY[check_similarity]
  SIMILARITY --> GEN_DONE[return proposals + suggestedBackground]
```

### Chat interrupt/resume lifecycle

```mermaid
sequenceDiagram
  participant API as AiChatService API flow
  participant G as ChatGraphService
  participant T as Tool handler
  participant C as Checkpoint saver
  participant UI as Frontend/UI decision

  API->>G: stream(sessionId, enrichedPrompt)
  G->>T: run_tools (when model emits tool calls)
  T-->>G: side effects + optional __needs_interrupt
  alt interrupt required
    G->>C: save checkpoint(thread_id=sessionId)
    G-->>API: interrupt(PendingProposalsPayload)
    API-->>UI: pause for user decision
    UI-->>API: resume(decision)
    API->>G: resume(sessionId, decision)
    G->>C: load checkpoint + continue
  end
  G-->>API: done(final snapshot state)
```

---

## Chat Graph

### Runtime components

- `AiChatService`
  - Entry point for REST/SSE chat APIs.
  - Persists user/assistant messages.
  - Enriches input context (current route, current test case, app manual hints).
  - Caches pending proposal context between turns.

- `ChatGraphService`
  - Builds LangGraph and tool set on module init.
  - Uses `ChatGoogleGenerativeAI` via the model-card factory, with fallback Gemini set to `gemini-3.5-flash`.
  - Optionally configures `PostgresSaver` checkpointing from `DATABASE_URL`.
  - Streams model output tokens and status events.

- `chat-graph.ts`
  - Graph nodes:
    - `call_model`
    - `run_tools`
  - Conditional loop:
    - if tool calls exist -> run tools -> call model again
    - else finish

- `chat-tools.ts`
  - Defines tool schemas and handlers.
  - Encodes side effects in tool outputs (references, pending payloads, interrupt marker).

- `chat-state.ts`
  - Defines state annotation and reducers for messages and side-effect accumulators.

### Stream flow (`sendMessageStream`)

1. Validate session ownership and service readiness.
2. Save user message to DB.
3. Build enriched prompt content from:
- user text
- active test-case snapshot (optional)
- page guidance hint (optional)
- app manual hint (optional)
4. Invoke `ChatGraphService.stream(...)`.
5. Emit SSE events:
- `token`
- `status`
- `interrupt`
- `done`
- `error`
6. On `done`, persist assistant message + metadata.

### Interrupt/resume flow

- Tools such as `generate_test_cases` and `refine_proposals` can mark `__needs_interrupt`.
- Graph emits `interrupt` with `PendingProposalsPayload`.
- API/UI pauses for user decision.
- Resume endpoint calls `ChatGraphService.resume(sessionId, decision)`.
- Resume continues graph from checkpoint and emits new `token` / `done` events.

### State-derived side effects

Done payloads are derived from graph snapshot state to avoid missing metadata during streaming:

- `references`
- `knowledgeReferences`
- `pendingProposals`
- `pendingFolderOptions`
- `pendingTestRun`
- `pendingTestCaseUpdate`

---

## Generation Graph

### Runtime components

- `AiGenerationService`
  - Constructs generation + refinement graphs on startup.
  - Exposes:
    - `generateFromAC`
    - `generateFromJira`
    - `refineProposals`

- `generation-graph.ts`
  - Pipeline nodes:
    1. `fetch_context`
    2. `generate`
    3. `validate_and_repair`
    4. `check_similarity`

- `generation-state.ts`
  - Defines state fields for AC text, context, proposals, feedback, and suggested background.

- `gherkin-utils.ts`
  - Prompt builders, proposal parsing, Gherkin validation/fix helpers, background extraction.

### Generation flow

1. Load profile/folder context where applicable.
2. Retrieve similar test cases via embeddings.
3. Retrieve product knowledge chunks.
4. Build prompt and invoke model.
5. Parse proposal payload.
6. Validate Gherkin; attempt repairs if invalid.
7. Attach `similarExisting` matches.
8. Return proposals and optional `suggestedBackground`.

---

## Configuration and gating

- `GOOGLE_API_KEY`
- Required for chat graph and generation graph model calls.
- When missing, graphs are not initialized and API responds with unavailable/error path.

- `DATABASE_URL`
- Optional for chat checkpoint persistence.
- When present, `PostgresSaver` enables resume across interruptions.

---

## Integration points

The graph layer orchestrates but delegates business logic to existing modules:

- `EmbeddingService`
- `ProductKnowledgeService`
- `AiGenerationService`
- `FoldersService`
- `GenerationProfilesService`
- `JiraService`
- `TestCasesService`

This keeps permission checks, data ownership rules, and write operations centralized in domain services.

---

## Extending the graph

### Add a new chat tool

1. Add tool schema + handler in `chat-tools.ts`.
2. Return plain output plus side effects via `withSideEffects(...)` if needed.
3. Add status label in `TOOL_STATUS` map for UI progress messaging.
4. If human approval is required, set `__needs_interrupt` and include a pending payload.

### Add a new pending payload type

1. Extend `ChatState` in `chat-state.ts`.
2. Extend shared payload types in `AiChatService` and frontend API types.
3. Include value in stream/resume done payload mapping from snapshot state.
4. Render review UI component in assistant panel.

### Adjust generation behavior

- Tune retrieval limits and similarity thresholds in `generation-graph.ts`.
- Update prompt composition and repair strategies in `gherkin-utils.ts`.

---

## Operational notes

- Stream token output and tool-status updates are decoupled from final side-effect payload assembly.
- Interrupt safety depends on checkpoint availability and stable thread IDs (`sessionId` as `thread_id`).
- Proposal refinement quality depends on preserved cached context (`acText`, optional `profileId`) across turns.
