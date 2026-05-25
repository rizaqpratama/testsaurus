# implementation_plan.md

## Scope
Complete remaining M2 gaps from `execution_plan.md`:
- Wire `activeWorkflowRunId` to workflow lifecycle in chat flow.
- Add broader switch-policy regression tests (auto-switch + hysteresis stickiness).

## Plan
1. Update `backend/src/ai-chat/ai-chat.service.ts`
- In the `test_case_generation` workflow chat branch, persist `activeWorkflowRunId` after run creation result is returned.
- Clear `activeWorkflowRunId` when the run reaches terminal state (`completed` or `failed`) before returning from handler.

2. Expand `backend/src/ai-chat/intent-controller.service.spec.ts`
- Add test for safe high-confidence switch to `auto_switch`.
- Add test for low margin over current confidence to keep stable intent (`stay`).

3. Validation
- Run targeted backend tests for intent controller and workflow service.
- If targeted tests pass, update `task.md` with completed work and verification commands.

## RequestFeedback
true
