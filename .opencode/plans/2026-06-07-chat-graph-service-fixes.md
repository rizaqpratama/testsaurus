# ChatGraphService Review Fixes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all 7 issues identified in the code review of `backend/src/ai-chat/graph/chat-graph.service.ts`.

**Architecture:** All changes are confined to `chat-graph.service.ts`. We extract shared helpers, fix type casts, add observability, and harden the DB URL.

**Tech Stack:** NestJS, LangGraph, TypeScript, PostgreSQL

---

## Files to Modify

| File | Change |
|------|--------|
| `backend/src/ai-chat/graph/chat-graph.service.ts` | All 7 fixes |

---

### Task 1: Fix fragile DB URL construction

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts:77-82`

- [ ] **Step 1: Add `encodeURIComponent` to DB URL**

Replace lines 77-82:

```ts
    const dbHost = this.config.get<string>('DB_HOST', 'localhost');
    const dbPort = this.config.get<string>('DB_PORT', '5432');
    const dbUser = this.config.get<string>('DB_USERNAME', 'testsaurus_dev');
    const dbPass = this.config.get<string>('DB_PASSWORD', 'testsaurus_dev');
    const dbName = this.config.get<string>('DB_NAME', 'testsaurus');
    const dbUrl = `postgresql://${dbUser}:${dbPass}@${dbHost}:${dbPort}/${dbName}`;
```

With:

```ts
    const dbHost = this.config.get<string>('DB_HOST', 'localhost');
    const dbPort = this.config.get<string>('DB_PORT', '5432');
    const dbUser = encodeURIComponent(this.config.get<string>('DB_USERNAME', 'testsaurus_dev'));
    const dbPass = encodeURIComponent(this.config.get<string>('DB_PASSWORD', 'testsaurus_dev'));
    const dbName = this.config.get<string>('DB_NAME', 'testsaurus');
    const dbUrl = `postgresql://${dbUser}:${dbPass}@${dbHost}:${dbPort}/${dbName}`;
```

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck` (from repo root)
Expected: PASS

---

### Task 2: Extract shared stream-event processing helper

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts`

- [ ] **Step 1: Add private `processStreamChunk` method to `ChatGraphService`**

Insert after the `buildSummaryAsync` method (after line 145), before the `stream()` method:

```ts
  private *processStreamChunk(
    msg: unknown,
    thinkingState: { startedAt?: number },
  ): Generator<StreamEvent> {
    if (!(msg instanceof AIMessageChunk)) return;
    const extracted = extractChunkContent(msg.content);
    if (extracted.thinking) {
      const now = Date.now();
      thinkingState.startedAt ??= now;
      yield {
        type: 'thinking',
        data: {
          text: extracted.thinking,
          elapsedSeconds: Math.max(1, Math.floor((now - thinkingState.startedAt) / 1000)),
        },
      };
    }
    if (extracted.text) {
      yield { type: 'token', data: { text: extracted.text } };
    }
    if ((msg as any).additional_kwargs?.tool_calls) {
      for (const tc of (msg as any).additional_kwargs.tool_calls as any[]) {
        const name = tc?.function?.name as string | undefined;
        if (name) {
          const statusText = TOOL_STATUS[name];
          if (statusText) yield { type: 'status', data: { text: statusText } };
        }
      }
    }
  }
```

- [ ] **Step 2: Add private `readSnapshotDone` method to `ChatGraphService`**

Insert right after `processStreamChunk`:

```ts
  private async readSnapshotDone(threadId: string): Promise<Omit<Extract<StreamEvent, { type: 'done' }>, 'type'>> {
    const snapshot = await this.graph.getState({ configurable: { thread_id: threadId } });
    const snapshotValues = (snapshot?.values ?? {}) as {
      references?: { id: number; similarity?: number }[];
      knowledgeReferences?: any[];
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: any[];
      pendingTestRun?: any;
      pendingTestCaseUpdate?: any;
      pendingJiraQuality?: PendingJiraQualityPayload;
    };

    const references = deduplicateRefs(snapshotValues.references ?? []);
    const knowledgeReferences = snapshotValues.knowledgeReferences ?? [];

    return {
      messageId: -1,
      references,
      knowledgeReferences,
      ...(snapshotValues.pendingProposals ? { pendingProposals: snapshotValues.pendingProposals } : {}),
      ...(snapshotValues.pendingFolderOptions ? { pendingFolderOptions: snapshotValues.pendingFolderOptions } : {}),
      ...(snapshotValues.pendingTestRun ? { pendingTestRun: snapshotValues.pendingTestRun } : {}),
      ...(snapshotValues.pendingTestCaseUpdate ? { pendingTestCaseUpdate: snapshotValues.pendingTestCaseUpdate } : {}),
      ...(snapshotValues.pendingJiraQuality ? { pendingJiraQuality: snapshotValues.pendingJiraQuality } : {}),
    };
  }
```

- [ ] **Step 3: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

---

### Task 3: Refactor `stream()` to use extracted helpers

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts` — `stream()` method

- [ ] **Step 1: Replace stream's event-processing and snapshot blocks**

Replace the entire `stream()` method body (lines 147-300) with:

```ts
  async *stream(
    sessionId: number,
    userMessage: string,
    systemPrompt: string,
    history: AiChatMessage[],
    configurable: Omit<ChatToolConfigurable, 'thread_id' | 'userMessage' | 'sessionId'>,
    resolvedLlm: ResolvedLlmForChat,
  ): AsyncGenerator<StreamEvent> {
    const threadId = String(sessionId);
    const baseMessages = this.buildHistory(history);

    const graphConfig = {
      configurable: {
        thread_id: threadId,
        sessionId,
        userMessage,
        ...configurable,
        __resolvedChatLlm: resolvedLlm,
      } satisfies ChatToolConfigurable,
      streamMode: 'messages' as const,
    };

    const input = {
      messages: [...baseMessages, new HumanMessage(userMessage)],
      projectId: configurable.projectId,
      sessionId,
      actorId: configurable.actorId,
      systemPrompt,
    };

    this.logger.debug(`graph.stream:start ${JSON.stringify({
      sessionId,
      actorId: configurable.actorId,
      projectId: configurable.projectId,
      userMessage: userMessage.slice(0, 240),
      historyCount: history.length,
    })}`);

    const thinkingState: { startedAt?: number } = {};

    try {
      for await (const [msg] of await this.graph.stream(input, graphConfig) as any) {
        this.logger.debug(`graph.stream:event ${JSON.stringify({
          sessionId,
          messageType: msg?.constructor?.name ?? 'unknown',
          hasToolCalls: !!msg?.additional_kwargs?.tool_calls,
          content: extractChunkContent(msg instanceof AIMessageChunk ? msg.content : ''),
        })}`);
        yield* this.processStreamChunk(msg, thinkingState);
      }
    } catch (err: any) {
      this.logger.error(
        `Chat stream failed: ${JSON.stringify({
          context: {
            sessionId,
            actorId: configurable.actorId,
            projectId: configurable.projectId,
            model: resolvedLlm.snapshot,
          },
          summary: summarizeLlmError(err),
        })}`,
      );
      yield { type: 'error', data: { message: err.message ?? 'Stream error' } };
      return;
    }

    const snapshot = await this.graph.getState({ configurable: { thread_id: threadId } });
    const snapshotValues = (snapshot?.values ?? {}) as {
      references?: { id: number; similarity?: number }[];
      knowledgeReferences?: any[];
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: any[];
      pendingTestRun?: any;
      pendingTestCaseUpdate?: any;
      pendingJiraQuality?: PendingJiraQualityPayload;
    };

    const interrupts = snapshot?.tasks?.[0]?.interrupts ?? [];
    this.logger.debug(`graph.stream:snapshot ${JSON.stringify({
      sessionId,
      interrupts: interrupts.length,
      hasPendingProposals: !!snapshotValues.pendingProposals,
      hasPendingJiraQuality: !!snapshotValues.pendingJiraQuality,
      hasPendingTestRun: !!snapshotValues.pendingTestRun,
      hasPendingTestCaseUpdate: !!snapshotValues.pendingTestCaseUpdate,
      references: (snapshotValues.references ?? []).length,
      knowledgeReferences: (snapshotValues.knowledgeReferences ?? []).length,
    })}`);
    if (interrupts.length > 0) {
      const jiraPayload = snapshotValues.pendingJiraQuality;
      const proposalsPayload = snapshotValues.pendingProposals;
      if (proposalsPayload) {
        yield {
          type: 'interrupt',
          data: {
            interruptType: 'proposal_review',
            payload: proposalsPayload,
          },
        };
        return;
      }
      if (jiraPayload) {
        yield {
          type: 'interrupt',
          data: {
            interruptType: 'jira_quality',
            payload: jiraPayload,
          },
        };
        return;
      }
    }

    const doneData = await this.readSnapshotDone(threadId);

    this.logger.debug(`graph.stream:snapshot ${JSON.stringify({
      sessionId,
      references: doneData.references.length,
      knowledgeReferences: doneData.knowledgeReferences.length,
    })}`);

    yield { type: 'done', data: doneData };
  }
```

Key changes:
- Uses `yield* this.processStreamChunk(msg, thinkingState)` instead of inline processing
- Removes `THINKING_STARTED_AT` Symbol hack — uses a plain local `thinkingState` object
- Uses `yield { type: 'interrupt', ... }` without the `as unknown as 'done'` cast
- Uses `this.readSnapshotDone(threadId)` for the non-interrupt path

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

---

### Task 4: Refactor `resume()` to use extracted helpers and add missing status events

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts` — `resume()` method

- [ ] **Step 1: Replace resume's event-processing and snapshot blocks**

Replace the entire `resume()` method body (lines 302-399) with:

```ts
  async *resume(
    sessionId: number,
    decision: 'approved' | 'rejected',
    resolvedLlm: ResolvedLlmForChat,
    actorId: number,
  ): AsyncGenerator<StreamEvent> {
    const threadId = String(sessionId);
    const graphConfig = {
      configurable: {
        thread_id: threadId,
        __resolvedChatLlm: resolvedLlm,
        sessionId,
        actorId,
      } as ChatToolConfigurable,
      streamMode: 'messages' as const,
    };

    this.logger.debug(`graph.resume:start ${JSON.stringify({ sessionId, actorId, decision })}`);

    const thinkingState: { startedAt?: number } = {};

    try {
      for await (const [msg] of await this.graph.stream(new Command({ resume: decision }), graphConfig as any) as any) {
        this.logger.debug(`graph.resume:event ${JSON.stringify({
          sessionId,
          messageType: msg?.constructor?.name ?? 'unknown',
          hasToolCalls: !!msg?.additional_kwargs?.tool_calls,
        })}`);
        yield* this.processStreamChunk(msg, thinkingState);
      }
    } catch (err: any) {
      this.logger.error(
        `Chat resume failed: ${JSON.stringify({
          context: {
            sessionId,
            actorId,
            model: resolvedLlm.snapshot,
          },
          summary: summarizeLlmError(err),
        })}`,
      );
      yield { type: 'error', data: { message: err.message ?? 'Resume stream error' } };
      return;
    }

    const doneData = await this.readSnapshotDone(threadId);

    this.logger.debug(`graph.resume:snapshot ${JSON.stringify({
      sessionId,
      references: doneData.references.length,
      knowledgeReferences: doneData.knowledgeReferences.length,
    })}`);

    yield { type: 'done', data: doneData };
  }
```

Key changes:
- Uses `yield* this.processStreamChunk(msg, thinkingState)` — **fixes missing status events for tool calls** (issue #5)
- Removes `THINKING_STARTED_AT` Symbol hack
- Uses `this.readSnapshotDone(threadId)` for snapshot processing

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

---

### Task 5: Remove unused `THINKING_STARTED_AT` Symbol

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts`

- [ ] **Step 1: Delete the Symbol constant**

Remove line 27:

```ts
const THINKING_STARTED_AT = Symbol('thinking_started_at');
```

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS (nothing references it after Tasks 3-4)

---

### Task 6: Add observability to `buildSummaryAsync`

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts` — `buildSummaryAsync` method

- [ ] **Step 1: Log errors in the catch block**

Replace the empty catch block (around line 140-142):

```ts
      } catch {
        /* ignore */
      }
```

With:

```ts
      } catch (err: any) {
        this.logger.debug(`Async summary generation failed: ${err?.message ?? err}`);
      }
```

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

---

### Task 7: Add doc comment to `buildSummaryAsync`

**Files:**
- Modify: `backend/src/ai-chat/graph/chat-graph.service.ts` — `buildSummaryAsync` method

- [ ] **Step 1: Add clarifying doc comment**

Replace:

```ts
  buildSummaryAsync(messages: AiChatMessage[]): void {
```

With:

```ts
  /**
   * Fire-and-forget LLM call to warm caches / prime context for long conversations.
   * The result is discarded — this is an optimization hint, not a data source.
   * Actual history summarization is handled by buildHistory() which truncates messages.
   */
  buildSummaryAsync(messages: AiChatMessage[]): void {
```

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: PASS

---

### Task 8: Final verification

- [ ] **Step 1: Run full typecheck**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 2: Run backend tests**

Run: `npm run test:backend`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add backend/src/ai-chat/graph/chat-graph.service.ts
git commit -m "fix: address all review findings in ChatGraphService

- Encode DB URL credentials to handle special characters
- Extract processStreamChunk and readSnapshotDone helpers
- Fix missing status events in resume() for tool calls
- Remove THINKING_STARTED_AT Symbol hack, use local state
- Remove unnecessary 'as unknown as' type casts on interrupt events
- Add debug logging to buildSummaryAsync catch block
- Add doc comment clarifying buildSummaryAsync purpose"
```
