# LangGraph Migration Plan

## Context

The current AI system uses a hand-rolled agentic loop (`runAgentLoop` / `runAgentLoopStream`) in `ai-chat.service.ts` calling Google Gemini directly via `@google/genai`. The 17-tool agentic chat, the generation pipeline, and the RAG/embedding system are all custom-wired with no graph abstraction. This makes it hard to extend, test, and observe. The migration introduces `@langchain/langgraph` as the orchestration layer for all three subsystems, adds proper human-in-the-loop via `interrupt()` for proposal approval, and retains all existing TypeORM persistence (messages, sessions, feedback) unchanged.

**Choices**: full system scope, keep Gemini, keep TypeORM/Postgres for messages, use LangGraph `interrupt()` for pending proposals.

---

## New Dependencies (`backend/package.json`)

Add:
```json
"@langchain/langgraph": "^0.2.x",
"@langchain/core": "^0.3.x",
"@langchain/google-genai": "^2.1.x",
"@langchain/langgraph-checkpoint-postgres": "^0.0.x"
```

Remove after migration complete:
- `langsmith` (LangChain auto-traces via `LANGSMITH_API_KEY` env var)
- `@google/genai` for generation/chat (keep for embeddings only — `@langchain/google-genai` embeddings API is still evolving)

---

## Architecture Overview

### Dual persistence model
| Layer | What | Tables |
|---|---|---|
| TypeORM | User/assistant messages, sessions, feedback | `ai_chat_sessions`, `ai_chat_messages`, `ai_chat_feedback` — **unchanged** |
| `PostgresSaver` | LangGraph graph state snapshots (for interrupt/resume) | `checkpoints`, `checkpoint_blobs`, `checkpoint_writes` — auto-created via `checkpointer.setup()` |

### Thread ID strategy
`threadId = String(sessionId)` — one LangGraph thread per TypeORM chat session.

---

## Phase 0 — Dependencies & Scaffolding

**Goal**: Install packages, create directories, initialize `PostgresSaver` — no behavioral changes.

Files changed:
- `backend/package.json` — add 4 packages above
- `backend/src/ai-chat/ai-chat.module.ts` — add `PostgresSaverProvider` (async NestJS provider that calls `await checkpointer.setup()` on `onModuleInit`)
- Create empty directories: `backend/src/ai-chat/graph/`, `backend/src/ai-generation/graph/`

---

## Phase 1 — Embedding Abstraction + LangChain Retriever Adapters

**Goal**: Introduce an `EmbeddingProvider` interface so the embedding backend (currently Gemini `gemini-embedding-001`) can be swapped without touching callers. Then wrap existing services as `BaseRetriever` subclasses.

### 1a — `EmbeddingProvider` interface

New file: `backend/src/embedding/embedding-provider.interface.ts`

```typescript
export interface EmbeddingProvider {
  /** Generate a vector for a single text string */
  embedQuery(text: string): Promise<number[]>;
  /** Generate vectors for multiple texts (batch) */
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');
```

New file: `backend/src/embedding/providers/gemini-embedding.provider.ts` — implements `EmbeddingProvider` using the existing `@google/genai` calls currently inline in `EmbeddingService`.

`backend/src/embedding/embedding.service.ts` — refactor to inject `@Inject(EMBEDDING_PROVIDER) private readonly provider: EmbeddingProvider` and delegate all `generateEmbedding()` calls to it. Remove direct `GoogleGenAI` instantiation from this service.

`backend/src/embedding/embedding.module.ts` — provide `GeminiEmbeddingProvider` as `EMBEDDING_PROVIDER` token. Swapping to a different provider (e.g., OpenAI, Vertex AI, local model) requires only changing this binding.

Future providers (not implemented now, but the interface supports them):
- `backend/src/embedding/providers/openai-embedding.provider.ts`
- `backend/src/embedding/providers/vertex-embedding.provider.ts`

### 1b — LangChain Retriever Adapters

New files:
- `backend/src/embedding/test-case-retriever.ts` — `TestCaseRetriever extends BaseRetriever`, wraps `embeddingService.searchByText(projectId, query, 10)`, returns `Document[]`
- `backend/src/product-knowledge/knowledge-retriever.ts` — `KnowledgeRetriever extends BaseRetriever`, wraps `productKnowledgeService.searchChunks(projectId, query)`, returns `Document[]`

Because `EmbeddingService` now delegates to `EmbeddingProvider`, swapping the embedding model automatically propagates to all retrievers and graph nodes without further changes.

---

## Phase 2 — 17 LangChain Tool Objects

**Goal**: Convert the 17 Gemini `functionDeclarations` + `executeToolInner()` switch cases into LangChain `tool()` objects.

New file: `backend/src/ai-chat/graph/chat-tools.ts`

Pattern:
```typescript
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

export const makeSearchTestCasesTool = (embeddingService: EmbeddingService) =>
  tool(
    async ({ query }, config) => {
      const { projectId } = config!.configurable!;
      const hits = await embeddingService.searchByText(projectId, query, 10);
      return hits.length ? hits.map(h => `${h.refId}: ${h.title}`).join('\n') : 'No results.';
    },
    { name: 'search_test_cases', description: '...', schema: z.object({ query: z.string() }) },
  );
```

Factory: `makeChatTools(services): StructuredTool[]` — injectable from `AiChatService`.

`generate_test_cases` tool returns a JSON string with a `__needs_interrupt: true` marker; the `run_tools` node detects this and calls `interrupt()` — keeping the tool itself pure.

Context (`projectId`, `actorId`, `jiraCreds`) flows via `config.configurable`, set at `graph.stream()` call time.

Reused verbatim: all logic from `executeToolInner()` switch cases in `ai-chat.service.ts:703–1102`.

---

## Phase 3 — Chat StateGraph

**Goal**: Replace `runAgentLoop()` / `runAgentLoopStream()` with a LangGraph `StateGraph`.

### State shape

New file: `backend/src/ai-chat/graph/chat-state.ts`

```typescript
export const ChatAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({ reducer: messagesStateReducer, default: () => [] }),
  projectId: Annotation<number>(),
  sessionId: Annotation<number>(),
  actorId: Annotation<number>(),
  systemPrompt: Annotation<string>(),
  jiraCreds: Annotation<JiraCreds | undefined>(),
  // Accumulating side-effects
  references: Annotation<MessageReference[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  knowledgeReferences: Annotation<KnowledgeReference[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  // Interrupt payloads (last-write)
  pendingProposals: Annotation<PendingProposalsPayload | undefined>(),
  pendingFolderOptions: Annotation<FolderOption[] | undefined>(),
  pendingTestRun: Annotation<PendingTestRunPayload | undefined>(),
  pendingTestCaseUpdate: Annotation<PendingTestCaseUpdatePayload | undefined>(),
});
```

### Graph nodes & edges

New file: `backend/src/ai-chat/graph/chat-graph.ts`

```
START → prepare_context → call_model → shouldContinue?
                                         ↓ tool_calls      ↓ no tool_calls
                                       run_tools          END
                                         ↓
                                       call_model (loop, max 12 rounds)
```

- **`prepare_context`**: runs `compressHistory()` (existing logic, ported verbatim), converts TypeORM messages to `BaseMessage[]`, prepends `SystemMessage(systemPrompt)`, injects test case / page / manual context into last user message.
- **`call_model`**: `new ChatGoogleGenerativeAI({ model: 'gemini-3-flash-preview' }).bindTools(chatTools).invoke(state.messages)` — appends `AIMessage` to messages channel.
- **`run_tools`**: custom node (not built-in `ToolNode`) — iterates `lastMessage.tool_calls`, calls each tool, appends `ToolMessage[]`. If `generate_test_cases` result has `__needs_interrupt`, calls `interrupt(payload)` from `@langchain/langgraph`.
- **`shouldContinue`**: returns `'run_tools'` if last message has tool_calls, else `END`.

New file: `backend/src/ai-chat/graph/chat-graph.service.ts` — `@Injectable()` holding the compiled graph + `PostgresSaver`, exposing `runStream(sessionId, input, configurable)` and `resume(sessionId, decision)`.

### Changes to `ai-chat.service.ts`
Remove: `genAI` field, `runAgentLoop()`, `runAgentLoopStream()`, `executeTool()`, `executeToolInner()`, `TOOL_DECLARATIONS`, `toolResultCache`, `pendingProposalCache`, `wrapGemini` import.

Keep: `compressHistory()` (moved to `prepare_context` node), `summarizeMessages()` (refactored to use `ChatGoogleGenerativeAI`), `generateAndSaveTitle()`, `resolveJiraCreds()`, all TypeORM persistence methods, session CRUD, feedback methods.

`sendMessageStream()` becomes a thin wrapper: prepares inputs → calls `chatGraphService.runStream()` → maps `AIMessageChunk` events to existing SSE event types.

### Streaming

```typescript
const stream = await graph.stream(input, {
  streamMode: 'messages',
  configurable: { thread_id: String(sessionId), projectId, actorId, jiraCreds },
});

for await (const [msg, metadata] of stream) {
  if (msg instanceof AIMessageChunk && msg.content) {
    res.write(`event: token\ndata: ${JSON.stringify({ text: msg.content })}\n\n`);
  }
}
```

---

## Phase 4 — Interrupt / Resume Endpoint

**Goal**: Human-in-the-loop for proposal approval via LangGraph `interrupt()`.

### New SSE event type
```typescript
| { type: 'interrupt'; data: { payload: PendingProposalsPayload } }
```
Emitted when the graph pauses at `generate_test_cases`. The `done` event is NOT sent on the initial stream — only on the resume stream.

### New backend endpoint
`backend/src/ai-chat/ai-chat.controller.ts`:
```
POST /api/v1/ai/sessions/:id/resume
Body: { decision: 'approved' | 'rejected' }
Response: SSE stream (identical headers to /stream)
```

New `resumeSession()` method in `ai-chat.service.ts`:
```typescript
async *resumeSession(sessionId, userId, decision): AsyncGenerator<StreamEvent> {
  // verify session ownership
  // graph.stream(new Command({ resume: decision }), { configurable: { thread_id: String(sessionId) } })
  // stream tokens as normal; on graph END, save assistant message to TypeORM
}
```

### Frontend changes
`frontend/src/lib/api/ai-chat.ts`:
- Add `'interrupt'` to `StreamEvent` union
- Add `resumeSession(sessionId, decision)` async generator (same SSE parsing as `streamMessage`)

`frontend/src/components/ai/AiAssistantPanel.tsx`:
- Add state: `interruptedSession: { sessionId: number; payload: PendingProposalsPayload } | null`
- Handle `event.type === 'interrupt'` in send loop: set `interruptedSession`, stop streaming
- `ProposalReviewCard` approve/reject → call `resumeSession()` instead of sending new message
- Disable message input while `interruptedSession !== null`

---

## Phase 5 — Generation Graphs

**Goal**: Migrate `AiGenerationService` pipeline to LangGraph.

New files:
- `backend/src/ai-generation/graph/generation-state.ts` — `GenerationAnnotation` with fields: `acText`, `profileContent`, `folderBackground`, `existingContext`, `knowledgeContext`, `rawProposed`, `validated`, `proposals`, `suggestedBackground`, `error`
- `backend/src/ai-generation/graph/generation-graph.ts` — nodes:
  - `fetch_context`: `Promise.all([fetchProfile, fetchBackground, searchSimilar, searchKnowledge])` 
  - `generate`: `ChatGoogleGenerativeAI` call with JSON output, replace current direct `genAI.models.generateContent`
  - `validate_gherkin`: existing `validateProposalGherkin()` logic
  - `repair_gherkin`: existing `fixGherkinProposal()` logic (LLM repair call, loops back to `validate_gherkin`)
  - `check_similarity`: existing similarity search
  - Edges: `fetch_context → generate → validate_gherkin → (has_invalid? repair_gherkin → validate_gherkin) → check_similarity → END`
- `backend/src/ai-generation/graph/refinement-graph.ts` — simpler: `fetch_context → refine → validate_gherkin → check_similarity → END`

Modified: `backend/src/ai-generation/ai-generation.service.ts`
- `generateFromAC()` → delegates to `GenerationGraph.run()`
- `refineProposals()` → delegates to `RefinementGraph.run()`
- `generateProfileSuggestion()` — keep as direct `ChatGoogleGenerativeAI` call (no graph needed for a single-shot call)
- All helpers (`buildPrompt`, `parseProposed`, `validateProposalGherkin`, `fixGherkinProposal`, `extractBackground`, `stripGherkinHeaders`) — reuse verbatim, moved to graph node implementations or a shared `backend/src/ai-generation/graph/gherkin-utils.ts`

---

## Phase 6 — Remove Legacy Code

Files changed:
- `backend/package.json` — remove `langsmith`; keep `@google/genai` for embeddings only
- `backend/src/ai-chat/ai-chat.service.ts` — remove any remaining `wrapGemini` / `@google/genai` imports
- `backend/src/ai-generation/ai-generation.service.ts` — same
- Add env vars: `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT=testsaurus` (to `.env.example`)

---

## Critical Files

| File | Change |
|---|---|
| `backend/src/ai-chat/ai-chat.service.ts` | Major rewrite — remove agent loop, keep persistence/helper methods |
| `backend/src/ai-chat/ai-chat.controller.ts` | Add `POST /ai/sessions/:id/resume` endpoint |
| `backend/src/ai-chat/ai-chat.module.ts` | Add `PostgresSaverProvider`, `ChatGraphService` |
| `backend/src/ai-generation/ai-generation.service.ts` | Delegate to generation graphs |
| `backend/package.json` | Add 4 packages, remove `langsmith` |
| `frontend/src/lib/api/ai-chat.ts` | Add `interrupt` event type, `resumeSession()` |
| `frontend/src/components/ai/AiAssistantPanel.tsx` | Handle interrupt event, wire resume |

New directories / files:
- `backend/src/ai-chat/graph/` — `chat-state.ts`, `chat-graph.ts`, `chat-graph.service.ts`, `chat-tools.ts`
- `backend/src/ai-generation/graph/` — `generation-state.ts`, `generation-graph.ts`, `refinement-graph.ts`, `gherkin-utils.ts`
- `backend/src/embedding/embedding-provider.interface.ts` — `EmbeddingProvider` interface + `EMBEDDING_PROVIDER` token
- `backend/src/embedding/providers/gemini-embedding.provider.ts` — Gemini implementation
- `backend/src/embedding/test-case-retriever.ts` — LangChain retriever adapter
- `backend/src/product-knowledge/knowledge-retriever.ts` — LangChain retriever adapter

Modified:
- `backend/src/embedding/embedding.service.ts` — inject `EmbeddingProvider`, remove direct `GoogleGenAI` calls
- `backend/src/embedding/embedding.module.ts` — bind `GeminiEmbeddingProvider` to `EMBEDDING_PROVIDER` token

---

## Verification

1. **Unit tests** — new `chat-graph.spec.ts` using `MemorySaver` (in-memory checkpointer) with mocked `ChatGoogleGenerativeAI`; assert normal flow reaches END, assert `generate_test_cases` raises interrupt, assert resume produces final message.
2. **Generation graph spec** — `generation-graph.spec.ts` with mocked services; assert each node state transition.
3. **SSE smoke tests** — `POST /stream` with search intent → `status` + `token` + `done` events; with generation intent → `status` + `interrupt` event; `POST /resume` with `approved` → `token` + `done`.
4. **LangSmith** — confirm traces appear without manual `wrapGemini` after removing `langsmith`.
5. **Run existing test suite** — `npm test` in `backend/` should pass (existing service-level specs may need mock updates for the new graph service dependency).
