# Implementation Plan

Status Legend: `[DONE]`, `[IN PROGRESS]`, `[PENDING]`

## Roadmap Phases
- [DONE] Phase 1: Schema + Migration (non-destructive)
- [DONE] Phase 2: TestSuite CRUD + basic suite settings
- [DONE] Phase 2.b: Integration URL fields
- [DONE] Phase 3: TestRun Domain Refactor
- [DONE] Phase 4: Snapshot-at-Trigger
- [DONE] Phase 5: Manual Run Wiring
- [DONE] Phase 6: GitHub App Connection (Settings + Persistence)
- [DONE] Phase 7: Trigger Dispatch (Testsaurus -> GitHub)
- [DONE] Phase 8: Ingest Endpoint (GitHub -> Testsaurus)
- [DONE] Phase 9: Run Filters + UI Enhancements
- [PENDING] Phase 10: Timeout + Reliability

## Active Pending Work
### Phase 10: Timeout + Reliability
- Scheduled job marks stale `pending`/`running` runs as `timed_out`.
- Retry-safe ingest and dispatch paths.
- Audit log entries for trigger/ingest transitions.
- Likely files:
  - `backend/src/scheduler/*` (or existing schedule module)
  - `backend/src/test-runs/*`

## Guardrails
- Preserve all existing data; no destructive migration.
- Feature-flag new GitHub execution paths until stable.
- Add integration tests for migration backfill, snapshot correctness, ingest idempotency, status transitions, and run summary calculations.

## Archived Completed Items (recent)
- Fixed backend DTO initialization order in `backend/src/llm-model-cards/dto/create-llm-model-card.dto.ts` to prevent `PersonalLlmSecretDto` pre-initialization runtime error.
- Backend build verification passed with `npm.cmd run build --workspace=backend`.

## Notes
- One-off plan fragments are intentionally removed from this file after completion.
- Use this file for current implementation direction only; use `task.md` for detailed execution history.
