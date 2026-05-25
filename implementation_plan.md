# implementation_plan.md

## Scope
Implement M4 backend-only:
- Unified SSE response envelope (chat + workflows stream endpoints).
- JSON-leak normalizer on final AI outputs.
- Final policy gate (PII redaction, safety blocking, side-effect confirmation metadata).
- Standardized guardrail event payloads in workflow runtime.
- Defer frontend parser updates to M4.5.

## Plan
1. Add shared backend guardrail service
- Create `AiResponseGuardrailService` for:
  - JSON leak detection/repair metadata
  - PII redaction
  - safety block checks
  - side-effect confirmation decision

2. Apply guardrails in workflow runtime
- In `WorkflowRunService`, process workflow outputs through the guardrail service before completion.
- Emit standardized `guardrail` events with `gate`, `action`, `reason`, `details`.
- Preserve current workflow behavior while annotating metadata.

3. Apply guardrails in AI chat final outputs
- In `AiChatService`, normalize + gate final assembled assistant reply in:
  - `sendMessageStream`
  - `resumeMessageStream`
  - `regenerateMessage`
- Persist normalized text in stored assistant message content.

4. Envelope every SSE event (backend)
- Update:
  - `AiChatController` SSE writers
  - `WorkflowsController` SSE writer
- Wrap every event payload with `{ data, meta, error? }`.

5. Tracker update
- Update `execution_plan.md` M4 progress and note FE defer to M4.5.
- Update `task.md` with implementation and verification status.

## Validation
- Run focused backend checks if possible.
- If build/tests are blocked by baseline environment issues, record blockers explicitly in `task.md`.
