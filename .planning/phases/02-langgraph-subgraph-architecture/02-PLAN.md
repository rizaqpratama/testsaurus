# LangGraph Subgraph Architecture — Implementation Plan

## Phase 1: Create Subgraph Scaffolds (Additive, No Behavior Change)

Create all new files and types without touching existing code.

### 1.1 Create directory structure

```
backend/src/ai-chat/graph/
  ├── parent-chat-annotation.ts
  ├── parent-chat-graph.ts
  ├── parent-chat-nodes.ts
  ├── chat-agent/
  │   ├── chat-agent-annotation.ts
  │   ├── chat-agent-graph.ts
  │   ├── chat-agent-tools.ts
  │   └── chat-agent-nodes.ts
  ├── jira-pipeline/
  │   ├── jira-pipeline-annotation.ts
  │   ├── jira-pipeline-graph.ts
  │   └── jira-pipeline-nodes.ts
  ├── coverage-pipeline/
  │   ├── coverage-pipeline-annotation.ts
  │   ├── coverage-pipeline-graph.ts
  │   └── coverage-pipeline-nodes.ts
  └── shared/
      └── jira-quality-evaluation.service.ts
```

### 1.2 Define state annotations

**`parent-chat-annotation.ts`** — Parent state:
```typescript
const ParentChatAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({ reducer: messagesStateReducer, default: () => [] }),
  projectId: Annotation<number>(),
  sessionId: Annotation<number>(),
  actorId: Annotation<number>(),
  systemPrompt: Annotation<string>(),
  activeLane: Annotation<'chat' | 'jira_pipeline' | 'coverage_pipeline' | 'automation_task'>({ default: () => 'chat' }),
  // Results from subgraphs that parent needs for SSE events
  references: Annotation<MessageReference[]>({ reducer: concatReducer, default: () => [] }),
  knowledgeReferences: Annotation<KnowledgeReference[]>({ reducer: concatReducer, default: () => [] }),
  pendingProposals: Annotation<PendingProposalsPayload | undefined>(),
  pendingFolderOptions: Annotation<FolderOption[] | undefined>(),
  pendingTestRun: Annotation<PendingTestRunPayload | undefined>(),
  pendingTestCaseUpdate: Annotation<PendingTestCaseUpdatePayload | undefined>(),
  pendingJiraQuality: Annotation<PendingJiraQualityPayload | undefined>(),
  // Jira pipeline inputs (set by classify_intent or configurable)
  jiraTicketId: Annotation<string | undefined>(),
  // Coverage pipeline inputs
  coverageQuery: Annotation<string | undefined>(),
});
```

**`chat-agent/chat-agent-annotation.ts`** — Same as current `ChatAnnotation`, minus routing fields. Add all 21 tools (5 from assistant-help merged).

**`jira-pipeline/jira-pipeline-annotation.ts`** — Isolated pipeline state:
```typescript
const JiraPipelineAnnotation = Annotation.Root({
  jiraTicketId: Annotation<string>(),
  jiraTicketData: Annotation<JiraTicketData | undefined>(),
  jiraQualityResult: Annotation<JiraQualityResult | undefined>(),
  jiraClarifications: Annotation<string[]>({ reducer: concatReducer, default: () => [] }),
  relatedTestCases: Annotation<TestCaseSummary[]>({ reducer: concatReducer, default: () => [] }),
  generationProfileContent: Annotation<string | undefined>(),
  generatedProposals: Annotation<ProposedTestCase[] | undefined>(),
  selectedFolderId: Annotation<number | undefined>(),
  proposalRevisionCount: Annotation<number>({ default: () => 0 }),
  references: Annotation<MessageReference[]>({ reducer: concatReducer, default: () => [] }),
  projectId: Annotation<number>(),
  actorId: Annotation<number>(),
  revisionFeedback: Annotation<string | undefined>(),
});
```

**`coverage-pipeline/coverage-pipeline-annotation.ts`** — Isolated pipeline state:
```typescript
const CoveragePipelineAnnotation = Annotation.Root({
  coverageQuery: Annotation<string>(),
  coverageScope: Annotation<{ folderId?: number; tagIds?: number[] } | undefined>(),
  coverageData: Annotation<CoverageAnalysisResult | undefined>(),
  coverageSummary: Annotation<string | undefined>(),
  references: Annotation<MessageReference[]>({ reducer: concatReducer, default: () => [] }),
  projectId: Annotation<number>(),
  actorId: Annotation<number>(),
});
```

### 1.3 Create shared Jira quality evaluation service

**`shared/jira-quality-evaluation.service.ts`** — Single implementation:

```typescript
@Injectable()
export class JiraQualityEvaluationService {
  // Heuristic evaluation (fast, no LLM)
  evaluateHeuristic(parent, subTasks): JiraQualityResult { ... }
  // LLM-based evaluation (detailed rubric)
  async evaluateWithLlm(parent, subTasks, llm): Promise<JiraQualityResult> { ... }
}
```

This replaces both:
- The 315-line `check_jira_ticket_quality` tool in `chat-tools.ts`
- The `evaluateJiraGenerationQuality()` in `jira-generation.workflow.ts`

### 1.4 Build graph skeletons (no behavior yet)

Each graph file exports a `buildXxxGraph(services)` function that compiles and returns the graph. Initially, nodes can be stubs that just pass through state.

### 1.5 Build parent graph

```typescript
const parentGraph = new StateGraph(ParentChatAnnotation)
  .addNode('classify_intent', classifyIntentNode)
  .addNode('chat_agent', chatAgentNode)
  .addNode('jira_pipeline', jiraPipelineNode)
  .addNode('coverage_pipeline', coveragePipelineNode)
  .addNode('placeholder_response', placeholderResponseNode)
  .addEdge(START, 'classify_intent')
  .addConditionalEdge('classify_intent', routeByLane)
  .addEdge('chat_agent', END)
  .addEdge('jira_pipeline', END)
  .addEdge('coverage_pipeline', END)
  .addEdge('placeholder_response', END)
  .compile({ checkpointer });
```

Node functions transform parent state → subgraph state → parent state.

### 1.6 Verify

- Existing tests still pass (no behavior change)
- New files compile with `npm run typecheck`
- Parent graph can be imported without circular deps

---

## Phase 2: Migrate Chat Agent into Subgraph

### 2.1 Move `call_model` and `run_tools` into `chat-agent/chat-agent-nodes.ts`

- Refactor from `buildChatGraph()` into separate node functions
- Keep `sanitizeContent()`, `sanitizeMessageForInvoke()`, `parseToolResult()` in the same file

### 2.2 Build `chat-agent/chat-agent-graph.ts`

```typescript
export function buildChatAgentGraph(tools, checkpointer, resolveChatModel) {
  return new StateGraph(ChatAgentAnnotation)
    .addNode('call_model', callModel)
    .addNode('run_tools', runTools)
    .addEdge(START, 'call_model')
    .addConditionalEdge('call_model', shouldContinue, { run_tools: 'run_tools', [END]: END })
    .addEdge('run_tools', 'call_model')
    .compile({ checkpointer }); // per-invocation, inherits parent
}
```

### 2.3 Merge 5 assistant-help tools into `chat-agent/chat-agent-tools.ts`

Combine `makeChatTools()` (16 tools) + `makeAssistantHelpTools()` (5 tools) into single `makeAllChatTools()`. Remove `allowedToolNames` filtering — all tools available in chat lane. The parent graph controls which lane runs, not tool filtering.

### 2.4 Wire `chat_agent` parent node

The node function invokes the compiled chat agent subgraph:

```typescript
async function chatAgentNode(state, config) {
  const result = await compiledChatAgent.invoke({
    messages: state.messages,
    projectId: state.projectId,
    sessionId: state.sessionId,
    actorId: state.actorId,
    systemPrompt: state.systemPrompt,
  }, config);
  return {
    messages: result.messages,
    references: result.references,
    knowledgeReferences: result.knowledgeReferences,
    pendingProposals: result.pendingProposals,
    // ... map subgraph outputs back to parent state
  };
}
```

### 2.5 Verify

- Chat functionality works via parent graph
- Assistant help queries route through chat agent subgraph with all tools
- Streaming events propagate correctly through parent
- Interrupt/resume works for proposals

---

## Phase 3: Implement Jira Pipeline Subgraph

### 3.1 Implement pipeline nodes

- `fetchJiraNode` — calls `JiraService.getTicketWithSubtasks()`
- `checkJiraQualityNode` — calls `JiraQualityEvaluationService.evaluateHeuristic()` or `evaluateWithLlm()`
- `askClarificationNode` — uses `interrupt()` for user input, sets `jiraClarifications`
- `fetchRelatedNode` — calls `EmbeddingService.searchSimilar()` + `TestCasesService` for related cases
- `applyProfileNode` — calls `GenerationProfilesService.getActive()`
- `generateGherkinNode` — calls `AiGenerationService.generateFromJira()` or `generateFromAC()`
- `proposeCasesNode` — uses `interrupt()` for approval/rejection/revision
- `writeCasesNode` — calls `TestCasesService.bulkCreate()`

### 3.2 Wire conditional edges

```typescript
.addEdge(START, 'fetch_jira')
.addEdge('fetch_jira', 'check_jira_quality')
.addConditionalEdge('check_jira_quality', routeJiraQuality, {
  quality_passed: 'fetch_related',
  quality_blocked: 'ask_clarification',
})
.addEdge('ask_clarification', 'check_jira_quality') // re-evaluate after clarification
.addEdge('fetch_related', 'apply_profile')
.addEdge('apply_profile', 'generate_gherkin')
.addEdge('generate_gherkin', 'propose_cases')
.addConditionalEdge('propose_cases', routeProposalDecision, {
  approved: 'write_cases',
  rejected: END,
  revise: 'generate_gherkin',
})
.addEdge('write_cases', END)
```

### 3.3 Add revision limit

`generate_gherkin` node checks `state.proposalRevisionCount`. If >= 3, force approved/rejected (no more revision).

### 3.4 Wire `jira_pipeline` parent node

Transform parent state → jira pipeline inputs, invoke subgraph, map outputs back.

### 3.5 Verify

- Jira flow works end-to-end: ticket fetch → quality check → (clarification) → generation → proposal → write
- Quality clarification interrupt/resume works
- Proposal approval/rejection interrupt/resume works
- Revision loop caps at 3
- Subgraph can be invoked independently (e.g., `compiledJiraPipeline.invoke({ jiraTicketId, projectId, actorId })`)

---

## Phase 4: Implement Coverage Pipeline Subgraph

### 4.1 Implement pipeline nodes

- `inferScopeNode` — LLM call to map user question to folder/tags + embedding similarity on folder names
- `fetchCoverageNode` — SQL query (ported from `CoverageAnalysisWorkflowHandler`)
- `summarizeCoverageNode` — LLM call to generate natural language summary

### 4.2 Wire edges

```typescript
.addEdge(START, 'infer_scope')
.addEdge('infer_scope', 'fetch_coverage')
.addEdge('fetch_coverage', 'summarize_coverage')
.addEdge('summarize_coverage', END)
```

### 4.3 Wire `coverage_pipeline` parent node

Same pattern as jira_pipeline: transform parent state → coverage inputs, invoke, map back.

### 4.4 Verify

- Coverage analysis works end-to-end via parent graph
- `infer_scope` correctly maps feature questions to folders
- Subgraph can be invoked independently

---

## Phase 5: Simplify AiChatService

### 5.1 Replace `sendMessageStream()` routing

Replace the ~500-line if/else router with:

```typescript
async *sendMessageStream(sessionId, userId, content, context) {
  // ... session lookup, message save, context enrichment (keep as-is) ...
  
  const input = { messages: [...history, new HumanMessage(enrichedContent)], ... };
  const config = { configurable: { thread_id: String(sessionId), ... }, streamMode: 'messages' };
  
  for await (const event of this.parentGraph.stream(input, config)) {
    yield mapParentStreamEvent(event);
  }
  
  // Post-stream: save message, generate title, emit done
  const state = await this.parentGraph.getState(config);
  // ... extract references, pending payloads from state ...
}
```

### 5.2 Replace `resumeMessageStream()`

```typescript
async *resumeMessageStream(sessionId, userId, decision) {
  const config = { configurable: { thread_id: String(sessionId), ... }, streamMode: 'messages' };
  for await (const event of this.parentGraph.stream(new Command({ resume: decision }), config)) {
    yield mapParentStreamEvent(event);
  }
}
```

### 5.3 Delete 3 in-memory caches

Remove from `AiChatService`:
- `pendingProposalCache`
- `pendingJiraQualityCache`
- `pendingWorkflowGenerationCache`

All state now lives in checkpointer.

### 5.4 Remove dependencies

Remove from `AiChatModule` providers and `AiChatService` constructor:
- `ParentChatGraphService` (trivial router, now a graph node)
- `AssistantHelpGraphService` (merged into chat agent subgraph)
- `WorkflowRunService` (workflows replaced by subgraphs)

### 5.5 Verify

- Full chat, Jira, and coverage flows work via parent graph
- Interrupt/resume works through parent graph
- No in-memory caches remain
- Title generation still works

---

## Phase 6: Delete Old Files + Clean Up

### 6.1 Delete files listed in 01-CONTEXT.md

See the "Files to Delete" section. Key deletions:
- `parent-chat-graph.ts`, `parent-chat-graph.service.ts`
- `assistant-help.graph.ts`, `assistant-help-graph.service.ts`, `assistant-help-state.ts`, `assistant-help-tools.ts`
- `generation-graph.ts`, `generation-state.ts`
- `jira-generation.graph.ts`, `test-case-generation.graph.ts`
- All workflow handlers, registry, run service, controller, entities, DTOs

### 6.2 Update `AiChatModule`

Remove `WorkflowsModule` import. Remove `WorkflowRunService`, `ParentChatGraphService`, `AssistantHelpGraphService` from providers. Add new providers: `JiraQualityEvaluationService`, pipeline graph builders.

### 6.3 Update `IntentControllerService`

Change intent labels:
- Remove: `test_case_generation`, `jira_generation`, `assistant_help`
- Add: `jira_pipeline`, `coverage_pipeline`
- Keep: `chat` (was `assistant_help` + default), `automation_task`

### 6.4 Clean up imports and module registration

Remove all references to deleted files. Update `database/data-source.ts` to remove workflow entities.

### 6.5 Verify

- `npm run typecheck` passes
- `npm run build` passes
- No orphan imports or dead references

---

## Phase 7: SSE Event Migration

### 7.1 Standardize interrupt events

Replace panel-specific SSE events with typed interrupt events:

```typescript
// Old (multiple event types):
{ type: 'panel_payload', data: { panelType: 'proposal_review', ... } }
{ type: 'flow_state_changed', data: { state: 'PROPOSAL_REVIEW_PENDING' } }

// New (unified interrupt event):
{ type: 'interrupt', data: { interruptType: 'proposal_review', payload: { ... } } }
{ type: 'flow_state_changed', data: { state: 'PROPOSAL_REVIEW_PENDING' } }  // keep for UX
```

### 7.2 Map subgraph stream events

Create `mapParentStreamEvent()` that normalizes events from different subgraphs:
- Chat agent subgraph: `token`, `thinking`, `status` → pass through
- Jira pipeline subgraph: node status updates → `status` events
- Coverage pipeline subgraph: node status updates → `status` events
- All subgraphs: `interrupt()` events → typed interrupt events

### 7.3 Update frontend (separate task)

Map frontend from `panel_payload` with `panelType` discriminator to `interrupt` with `interruptType` discriminator. This is a frontend-only change.

---

## Execution Order

Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6 → Phase 7

Each phase should be verified with `npm run typecheck` and `npm run build` before proceeding.

Phase 1 is purely additive — new files, no existing files modified. This minimizes risk.

Phases 2-4 modify existing behavior incrementally. After each phase, existing functionality must still work.

Phase 5 is the "big swap" — replacing the routing in AiChatService. This should be done only after Phases 2-4 are verified.

Phase 6 is cleanup — deletion of old files.

Phase 7 is frontend migration — can be done in parallel with Phases 3-6 as long as both old and new event formats are supported during transition.