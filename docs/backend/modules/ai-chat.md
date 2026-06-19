# AI Chat Module

**Path**: `backend/src/ai-chat/`  
**Controller**: `AiChatController`  
**Service**: `AiChatService`  
**Entities**: `AiChatSession`, `AiChatMessage`, `AiChatFeedback`

---

## Overview

Project-scoped AI chat with streaming SSE responses, tool use (test-case proposals, test-run creation, test-case updates), and interrupt/resume flow for human-in-the-loop decisions. Built on LangGraph with `ChatGraphService` orchestrating the graph pipeline.

---

## Entity Schema

```ts
@Entity('ai_chat_sessions')
class AiChatSession {
  id: number
  projectId: number
  userId: number
  title: string | null
  selectedModelCardId: number | null
  messages: AiChatMessage[]
  createdAt: Date
  updatedAt: Date
}

@Entity('ai_chat_messages')
class AiChatMessage {
  id: number
  sessionId: number
  role: 'user' | 'assistant'
  content: string
  references: MessageReference[] | null      // similar test cases
  knowledgeReferences: KnowledgeReference[] | null
  promptVersion: string | null
  usedLlmModelCardId: number | null
  usedLlmProvider: string | null
  usedLlmModelCardLabel: string | null
  createdAt: Date
}

@Entity('ai_chat_feedback')
class AiChatFeedback {
  id: number
  messageId: number | null
  sessionId: number
  projectId: number
  userId: number
  rating: 'thumbs_up' | 'thumbs_down'
  payload: { prompt, response, context } | null
  createdAt: Date
  updatedAt: Date
}
```

---

## API Endpoints

| Method | Path | Scope/Guard | Description |
|---|---|---|---|
| `POST` | `/projects/:projectId/ai/sessions` | `READ_TEST_CASES` | Create a new chat session |
| `GET` | `/projects/:projectId/ai/sessions` | `READ_TEST_CASES` | List user's sessions (last 20) |
| `GET` | `/ai/sessions/:id` | `READ_TEST_CASES` + ownership | Get session with messages |
| `PATCH` | `/ai/sessions/:id` | `READ_TEST_CASES` + ownership | Update `selectedModelCardId` |
| `DELETE` | `/ai/sessions/:id` | `READ_TEST_CASES` + ownership | Delete session and clear proposal cache |
| `POST` | `/ai/sessions/:id/messages/stream` | `READ_TEST_CASES` + ownership | Stream assistant reply via SSE |
| `POST` | `/ai/sessions/:id/messages` | `READ_TEST_CASES` + ownership | Send message (non-streaming) |
| `PATCH` | `/ai/messages/:id/feedback` | `READ_TEST_CASES` + ownership | Submit thumbs up/down feedback |
| `POST` | `/ai/messages/:id/regenerate` | `READ_TEST_CASES` + ownership | Regenerate assistant message |
| `POST` | `/ai/sessions/:id/resume` | `READ_TEST_CASES` + ownership | Resume after interrupt (approve/reject) |

---

## Service Logic

### `sendMessageStream(sessionId, userId, content, context)`
- Validates chat readiness (`chatGraph.isReady`) and LLM availability via `LlmModelCardsService`.
- Saves user message, enriches content with test-case context (if `testCaseId` provided) and page guidance hints.
- Streams through `ChatGraphService`, yielding `token`, `status`, `clear_tokens`, `done`, `interrupt`, and `error` events.
- On `done`, saves assistant message with references, knowledge references, and model metadata; auto-generates session title if unset.
- On `interrupt`, caches pending proposals in-memory with 24-hour TTL.

### `resumeMessageStream(sessionId, userId, decision)`
- Resumes a graph run after an `interrupt` event with user `approved` or `rejected` decision.
- Streams continuation tokens and saves the final assistant message.

### `regenerateMessage(messageId, userId)`
- Deletes the target assistant message and replays the preceding user message through the graph.
- Uses message history up to (but not including) the regenerated message.

### `submitFeedback(messageId, userId, rating)`
- Stores feedback with the preceding user message as `prompt` and the assistant message as `response`.
- Only assistant messages can be rated.

---

## Dependencies

- `EmbeddingService` — similar test-case retrieval
- `ProductKnowledgeService` — knowledge chunk retrieval
- `AiGenerationService` — test-case proposal generation
- `LlmModelCardsService` — model resolution
- `ChatGraphService` — LangGraph streaming orchestrator
- `PromptComposerService` — system prompt assembly
- `AppManualService` — page guidance context injection
