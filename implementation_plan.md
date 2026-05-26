## Phase 3 Implementation Plan - Jira Pipeline Subgraph

RequestFeedback: true

### Goal
Implement Jira pipeline behavior end-to-end in the new subgraph architecture: quality gate, clarification interrupt/resume, related-case retrieval, generation profile application, proposal review interrupt/resume with revision cap, and persisted test-case creation.

### Files In Scope
- Modify: `backend/src/ai-chat/graph/jira-pipeline/jira-pipeline-nodes.ts`
- Modify: `backend/src/ai-chat/graph/jira-pipeline/jira-pipeline-annotation.ts`
- Modify: `backend/src/ai-chat/graph/parent-chat-graph.ts`
- Modify: `backend/src/ai-chat/graph/parent-chat-annotation.ts`
- Modify: `backend/src/ai-chat/graph/parent-chat-graph.service.ts`
- Verify refs: `backend/src/ai-chat/graph/shared/jira-quality-evaluation.service.ts`
- Verify APIs: `backend/src/generation-profiles/generation-profiles.service.ts`, `backend/src/test-cases/test-cases.service.ts`, `backend/src/ai-generation/ai-generation.service.ts`

### Implementation Tasks

1) Finalize Jira pipeline state contract
- Keep `jiraClarifications` as accumulated list.
- Add explicit review decision carrier in state for resume handling:
  - `proposalDecision?: 'approved' | 'rejected' | 'revise'`
  - `revisionFeedback?: string`
- Ensure `proposalRevisionCount` remains reducer-backed and is incremented only on revise.

2) Implement quality + clarification loop correctly
- `checkJiraQualityNode`:
  - Use `evaluateWithLlm(...)` primarily.
  - If clarifications exist, append them to evaluation context by augmenting ticket AC text (without mutating source ticket).
- `askClarificationNode`:
  - Interrupt payload shape:
    - `type: 'jira_quality_clarification'`
    - `quality`, `questions`
  - On resume, capture clarification text array into `jiraClarifications`.
- `routeJiraQuality`:
  - Block only when readiness/mode indicate unusable generation.
  - Permit continuation for partial/full generation modes.

3) Implement related-case retrieval with real APIs
- Build AC query from parent + subtask AC.
- Use `EmbeddingService.searchByText(projectId, query, limit)`.
- Map response to `TestCaseSummary[]` deterministically.
- De-duplicate by id and keep top-N sorted by similarity.

4) Implement profile selection behavior
- `GenerationProfilesService` has `findByProject(projectId)` and `findOne(id)`.
- Choose profile by this precedence:
  1. Explicit profile from resume payload/config (if present)
  2. First profile returned by `findByProject` (stable alphabetical order per service)
  3. Undefined profile content
- Store selected profile content to pipeline state.

5) Implement generation + revision loop
- `generateGherkinNode`:
  - First pass: `AiGenerationService.generateFromJira({ projectId, userId, ticketId, profileId?, jiraCreds? })`
  - Revise pass (`proposalDecision === 'revise'` with feedback): call `refineProposals(...)` using:
    - AC text from ticket
    - existing proposals from state
    - feedback from state
    - selected profile id (if available)
- Revision cap behavior:
  - If `proposalRevisionCount >= 3`, force decision to `approved` route (no further revise).

6) Implement proposal interrupt/resume semantics
- `proposeCasesNode` must interrupt with payload including:
  - `type: 'proposal_review'`
  - `proposals`, `jiraTicketId`, `relatedTestCases`
- On resume, parse decision payload robustly:
  - supported: string (`approved|rejected|revise`) or object with `{ action, feedback, folderId }`
  - capture `selectedFolderId` and `revisionFeedback` when provided
  - default-safe behavior: reject on malformed payload

7) Implement persistence write path
- `writeCasesNode`:
  - Validate folder id and proposals exist.
  - Persist each proposal using `TestCasesService.create(folderId, dto)`.
  - Set defaults: `status: 'draft'`, preserve priority from proposal.
  - Return references in chat format (`id`, `refId`, `title`).
  - Partial-failure strategy: continue per item, collect successful refs, do not throw entire node unless zero succeeded.

8) Wire parent mapping for Jira lane outputs
- In `parent-chat-graph.ts` Jira node mapping:
  - Map generated proposals into parent `pendingProposals` payload with folder metadata.
  - Map created references into parent references.
  - Preserve `pendingJiraQuality` for clarification UI flow.

9) Verification
- Compile: `npx tsc --noEmit` (backend)
- Targeted tests/manual checks:
  - Jira ticket with poor AC -> clarification interrupt
  - Clarification resume -> re-check -> continue
  - Proposal review interrupt -> approve path writes cases
  - Revise path loops and stops at max 3
  - Reject path exits cleanly without writes

### Non-Goals (Phase 3)
- SSE event schema migration (Phase 7)
- Full `AiChatService` stream orchestration migration to parent graph (Phase 5)
- Deletion of legacy workflow files (Phase 6)

### Risks / Open Questions
- Resume payload exact shape from controller/service may vary; node parsing will be defensive and accept both string and object forms.
- Profile selection source (config vs resume payload) must be aligned with existing API contract during Phase 5 integration.
