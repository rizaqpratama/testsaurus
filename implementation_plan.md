# implementation_plan.md

## Scope
Fix current backend test regressions in AI chat test suite:
- Resolve Nest testing DI failure in `ai-chat.controller.integration.spec.ts` caused by `UserThrottlerGuard` dependencies.
- Resolve fallback intent expectation mismatch in `intent-controller.service.spec.ts` for Jira phrasing.

## Plan
1. Stabilize AI chat controller integration test module
- Update `backend/src/ai-chat/ai-chat.controller.integration.spec.ts` test module providers to stub `UserThrottlerGuard` with a minimal `canActivate` mock.
- Keep test behavior focused on SSE envelope assertions and avoid pulling throttler module wiring into this integration test.

2. Make fallback intent heuristics deterministic for Jira generation phrasing
- Update `backend/src/ai-chat/intent-controller.service.ts` fallback rule ordering so Jira-generation keywords are evaluated before coverage keywords.
- This preserves existing coverage behavior while ensuring messages containing both `jira` and `coverage`-adjacent terms still resolve to `jira_generation` when explicitly requesting generation from Jira.

3. Validate
- Run `npm run test` in `backend/` and confirm the previously failing tests pass.

## Expected Impact
- No production API contract changes.
- Test-only DI setup improvement plus internal fallback heuristic ordering fix.
