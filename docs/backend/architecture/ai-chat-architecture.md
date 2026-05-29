# AI Chat Architecture (Current Implementation)

This document describes the current end-to-end AI chat architecture in Testsaurus as implemented today.

## Scope and stack

- Backend: NestJS 11, LangGraph, LangChain model adapters
- Frontend: `AiAssistantPanel` and SSE-based chat streaming client
- Data: PostgreSQL entities for chat sessions, messages, feedback, and context/pending payload metadata

Primary code and docs references:

- `backend/src/ai-chat/`
- `backend/src/ai-chat/graph/`
- `frontend/src/components/ai/AiAssistantPanel.tsx`
- `frontend/src/lib/api/ai-chat.ts`
- `docs/backend/modules/ai-chat.md`
- `docs/backend/modules/ai-graph.md`

## Component map

### Frontend

- `AiAssistantPanel` renders chat UI, streaming state, and interrupt review actions.
- API layer (`frontend/src/lib/api/ai-chat.ts` + SSE client) sends stream/resume requests and consumes events.
- UI state is updated from SSE event types (`token`, `thinking`, `status`, `interrupt`, `done`, `error`).

### Backend

- `AiChatController`: exposes session, message stream, feedback, regenerate, and resume endpoints.
- `AiChatService`: request orchestration, ownership checks, context enrichment, persistence, and stream event emission.
- `ChatGraphService`: LangGraph runtime, tool execution loop, checkpointing/resume, and event streaming.
- Domain services (test cases, folders, generation, product knowledge, embeddings, Jira) provide side-effect and retrieval capabilities through tools.

### Model selection path

- Session may carry `selectedModelCardId`.
- `AiChatService` resolves the runtime model through `LlmModelCardsService`.
- If no explicit selection is available, backend fallback behavior applies based on active model-card configuration and environment.

## End-to-end runtime flow

1. Client creates/loads a chat session.
2. Client sends `POST /api/v1/ai/sessions/:id/messages/stream` with user message and optional context.
3. Backend validates ownership/readiness, persists the user message, and enriches prompt context.
4. `ChatGraphService` runs the graph and streams events.
5. Frontend renders token/status/thinking updates in real time.
6. On `done`, backend persists the assistant response with metadata and emits final payload.
7. If graph signals `interrupt`, backend emits interrupt payload and waits for explicit resume decision.

### SSE event lifecycle

- `token`: incremental text tokens
- `thinking`: reasoning/status pulse for UI
- `status`: tool/action progress status
- `interrupt`: human-in-the-loop pause payload
- `done`: terminal success payload with final message metadata
- `error`: terminal failure payload

## Interrupt/resume architecture

### Interrupt triggers

Tool workflows that need user confirmation (for example proposal acceptance/rejection or quality gates) can set interrupt markers in graph state.

### Checkpointing strategy

- Preferred: `PostgresSaver` when checkpoint persistence is configured.
- Fallback: `MemorySaver` when persistent checkpoint storage is unavailable.

### Resume flow

1. Frontend submits decision via `POST /api/v1/ai/sessions/:id/resume`.
2. Backend resumes graph execution from saved checkpoint/thread state.
3. Stream continues with `token`/`status` updates until `done` or `error`.
4. Final assistant message and metadata are persisted in normal completion path.

## Architecture diagrams

### High-level component diagram

```mermaid
flowchart LR
  UI[AiAssistantPanel] --> API[Frontend API/SSE Client]
  API --> CTRL[AiChatController]
  CTRL --> SVC[AiChatService]
  SVC --> GRAPH[ChatGraphService / LangGraph]
  GRAPH --> TOOLS[Chat Tools]
  TOOLS --> DOMAIN[TestCases/Folders/Jira/Knowledge/Generation Services]
  SVC --> DB[(PostgreSQL: sessions/messages/feedback)]
  GRAPH --> CP[(Checkpoint Saver: PostgresSaver or MemorySaver)]
```

### Stream + interrupt/resume sequence

```mermaid
sequenceDiagram
  participant U as User
  participant FE as Frontend (AiAssistantPanel)
  participant API as Backend API
  participant G as ChatGraphService
  participant DB as PostgreSQL

  U->>FE: Send message
  FE->>API: POST /ai/sessions/:id/messages/stream
  API->>DB: Persist user message
  API->>G: stream(sessionId, context)
  G-->>FE: token/status/thinking*
  alt interrupt required
    G-->>FE: interrupt(payload)
    U->>FE: Approve/Reject
    FE->>API: POST /ai/sessions/:id/resume
    API->>G: resume(sessionId, decision)
    G-->>FE: token/status*
  end
  G-->>API: done(final payload)
  API->>DB: Persist assistant message + metadata
  API-->>FE: done
```

## Extension points and operational notes

### Where to extend

- Add new tool behavior in `backend/src/ai-chat/graph/chat-tools.ts`.
- Add new state/pending payload fields in `chat-state.ts` and map them in `AiChatService`.
- Add frontend rendering for new pending payloads/review actions in `AiAssistantPanel`.

### Operational notes

- This page documents the current implementation, not a future target architecture.
- Checkpoint durability determines how robust interrupt/resume is across restarts.
- Readiness and model availability gates can short-circuit stream execution before graph run.
- Final persisted assistant metadata should be derived from terminal graph state to avoid loss from mid-stream partials.
