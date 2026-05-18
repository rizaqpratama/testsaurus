# Implementation Plan: Fix AI Chat Interrupt Typing + Clarification Flow

RequestFeedback = true

## Goal
Fix the three actionable review findings:
1. Interrupt payload type mismatch in frontend stream handling.
2. Backend interrupt branch caching Jira quality payload as proposals.
3. Clarification flow sending questions as if they were user answers.

## Why This Change
- The stream contract now allows `interrupt` payload to carry either proposal data or Jira quality data.
- Current consumers still assume proposal shape, which can cause runtime failures and invalid cache state.
- Clarification UX currently sends numbered questions back to the model as fake answers, which blocks useful follow-up.

## Planned Changes

### 1) Add interrupt payload type guards and branch by payload shape
- **File:** `frontend/src/lib/api/ai-chat.ts`
  - Introduce exported payload type aliases for interrupt payload union:
    - `InterruptPayload = PendingProposalsPayload | JiraQualityResult`
  - Update `StreamEvent` interrupt type to use `InterruptPayload`.
  - Update `SSEStreamData.payload` to union type.

- **File:** `frontend/src/components/ai/hooks/useChatMessages.ts`
  - Add local type guard helpers:
    - `isPendingProposalsPayload(payload): payload is PendingProposalsPayload`
    - `isJiraQualityResult(payload): payload is JiraQualityResult`
  - In `event.type === 'interrupt'`:
    - If proposals payload: keep existing proposal interrupt behavior.
    - If Jira payload: set Jira quality panel state and do not create proposal interrupt message/state.
  - Remove unsafe cast to `PendingProposalsPayload`.

### 2) Prevent backend proposal cache pollution
- **File:** `backend/src/ai-chat/ai-chat.service.ts`
  - Add a runtime type guard for proposal payload shape in `sendMessageStream`.
  - In interrupt handler:
    - Cache only when payload is proposal-shaped.
    - If payload is Jira quality-shaped, skip proposal cache write.
  - Keep yielding interrupt event unchanged for wire compatibility.

### 3) Fix clarification flow to gather real user answers
- **File:** `frontend/src/components/ai/hooks/useChatMessages.ts`
  - Replace current `startClarification` implementation:
    - Instead of auto-sending the questions as “answers”, prefill composer input with a template:
      - `Answer the clarifying questions:`
      - `1. <your answer>`
      - `2. <your answer>`
    - Focus remains on user input; no message is sent automatically.
    - Keep panel dismissal behavior (or close panel while user drafts).

## Additional Updates
- **File:** `frontend/src/components/ai/hooks/useChatMessages.test.ts`
  - Add tests for:
    - interrupt with proposals payload still sets interrupted proposal state.
    - interrupt with Jira quality payload opens quality state and does not set interrupted proposal state.
    - `startClarification` populates input template and does not invoke `sendMessage` immediately.

- **File:** `frontend/src/lib/api/ai-chat.ts` tests (if present) or hook tests only
  - Ensure union-typed interrupt parsing remains covered.

## Trade-offs
- Keeping a single `interrupt` event with union payload preserves backward compatibility but requires runtime guards in each consumer.
- A cleaner long-term design is a discriminated event (`interrupt_proposals`, `interrupt_jira_quality`) to remove shape checks.

## Open Questions
- None blocking for this patch.

