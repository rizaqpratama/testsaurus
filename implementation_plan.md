## Task
Update the Jira generation modal (`Generate Test Cases from AC`) so Jira-source generation calls the Jira generation subgraph used by chat flow, and add explicit `profileId` support in that subgraph path.

## Current State
- Modal `handleGenerate()` always calls `aiGenerationApi.generate(...)`, which uses `workflowsApi.run(...)` with `workflowType: 'test_case_generation'`.
- Chat Jira generation path already uses `ParentChatGraphService.runJiraPipeline(...)` via `AiChatService.handleJiraPipelineStream(...)`, but there is no non-SSE REST endpoint for modal consumption.

## Implementation Plan
1. Add a backend REST endpoint for modal use that invokes Jira subgraph directly:
   - Location: `AiChatController` (avoids module cycle between `AiGenerationModule` and `AiChatModule`).
   - Route: `POST /projects/:projectId/ai/generate-from-jira-subgraph`.
   - Input: `{ ticketId: string, folderId?: number, profileId?: number }`.
   - Behavior:
     - Resolve Jira creds with existing helper.
     - Call `ParentChatGraphService.runJiraPipeline({ jiraTicketId, projectId, actorId, jiraCreds, profileId, folderId })`.
     - Return normalized payload compatible with modal review: `{ proposals, suggestedBackground, references, jiraQualityResult, selectedFolderId }`.
2. Add `profileId` support in Jira subgraph invocation and nodes:
   - Extend `ParentChatGraphService.runJiraPipeline` input and invoke payload with `selectedProfileId` (+ optional `selectedFolderId`).
   - Update `applyProfileNode` in `jira-pipeline-nodes.ts`:
     - if `state.selectedProfileId` is set, load and use that profile first;
     - else keep existing fallback behavior (first profile).
   - Ensure downstream generation already consuming `state.selectedProfileId` continues unchanged.
3. Extend frontend API client:
   - Add `aiGenerationApi.generateFromJiraSubgraph(projectId, { ticketId, folderId?, profileId? })`.
4. Update modal generate behavior:
   - If source tab is `jira` and a ticket is available, call `generateFromJiraSubgraph`.
   - Keep `paste` source path on existing `aiGenerationApi.generate(...)` (AC-based workflow).
   - Reuse returned proposals in same review UI shape.
5. Verify:
   - Type check frontend/backend compile for touched files.
   - Confirm no behavioral change for paste-AC flow.

## Notes / Assumptions
- This change targets generation path only (not SSE/interrupt UI path).
- Workflow question result: in this repository, `workflowsApi.run(...)` is only visible on the frontend caller side; I could not find the backend `/workflows/run` implementation here, so whether that endpoint uses LLM cannot be proven from local code alone.

## RequestFeedback
true
