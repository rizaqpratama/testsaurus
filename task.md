# task.md

## Completed
- Implemented `implementation_plan.md` (AI chat architecture docs):
  - added `docs/backend/architecture/ai-chat-architecture.md` with current stack scope, component map, runtime flow, interrupt/resume design, and Mermaid diagrams
  - updated `docs/intro.md` to include the new AI chat architecture entry under core docs
- Added `implementation_plan.md` for M2 execution scope and validation steps.
- Wired chat workflow lifecycle state in `backend/src/ai-chat/ai-chat.service.ts`:
  - persist `activeWorkflowRunId` when `test_case_generation` workflow run returns a run id
  - clear `activeWorkflowRunId` on both terminal branches (`failed` and `completed`) before returning to client
- Expanded switch-policy regression coverage in `backend/src/ai-chat/intent-controller.service.spec.ts`:
  - safe high-confidence intent change triggers `auto_switch`
  - low confidence margin over current intent triggers hysteresis `stay`
- Implemented M3 DB-first metadata and governance surface:
  - added workflow metadata entities/tables for definitions, nodes, edges, and node prompt bindings
  - added migration `1751000000000-CreateWorkflowMetadataTables` with seed data for current workflows
  - added `WorkflowMetadataService` and wired runtime to prefer DB metadata with registry fallback
  - upgraded prompt snapshot resolver with deterministic `{{var}}` interpolation
  - added replay metadata API: `GET /api/v1/workflows/runs/:runId/replay-metadata`
  - added prompt usage API: `GET /api/v1/admin/prompts/where-used/:templateKey`
  - added shared interfaces for prompt usage and replay metadata payloads
- Implemented M4 backend guardrails and response-contract updates:
  - added `AiResponseGuardrailService` for JSON-leak normalization, PII redaction, safety blocking, and side-effect confirmation decisions
  - wrapped SSE payloads in envelope format for:
    - `POST /api/v1/workflows/run/stream`
    - `POST /api/v1/ai/sessions/:id/messages/stream`
    - `POST /api/v1/ai/sessions/:id/resume`
  - applied guardrail processing to final workflow outputs before persistence/emit
  - applied guardrail processing to final AI chat assistant text in stream/resume/regenerate paths
  - standardized workflow `guardrail` event payloads (`gate`, `action`, `reason`, `details`)
  - updated tracker note that FE migration is deferred to M4.5
- Implemented M4.5 frontend compatibility updates:
  - updated `frontend/src/lib/api/client.ts` SSE parser to unwrap enveloped backend payloads while keeping backward compatibility for legacy non-enveloped events
  - added client parser test coverage for enveloped SSE payload unwrapping in `frontend/src/lib/api/client.test.ts`

## Verification
- Verified file updates exist and paths resolve:
  - `docs/backend/architecture/ai-chat-architecture.md`
  - `docs/intro.md` link entry for AI chat architecture
- Attempted: `npm.cmd run test --workspace=backend -- intent-controller.service.spec.ts workflow-run.service.spec.ts`
- Blocked in current environment: `vitest` executable is not available (`'vitest' is not recognized as an internal or external command`).
- Attempted: `npm.cmd run build --workspace=backend`
- Blocked by existing workspace/tooling/type issues unrelated to this M3 change set (missing `vitest` type deps, missing langchain modules, shared export mismatches already present in baseline).
- Re-attempted after M4 backend changes: `npm.cmd run build --workspace=backend`
- Same baseline blockers remain (workspace dependency/type issues not introduced by this M4 change set).
- Attempted frontend targeted tests: `npm.cmd run test --workspace=frontend -- src/lib/api/client.test.ts src/lib/api/ai-chat.test.ts`
- Blocked in current environment: `vitest` executable is unavailable (`'vitest' is not recognized as an internal or external command`).

## Notes
- `activeWorkflowRunId` lifecycle updates are currently applied to the chat `test_case_generation` workflow branch, which is the active unified chat workflow path.
