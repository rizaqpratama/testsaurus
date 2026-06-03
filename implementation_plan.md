# Bamboo Variable Streamlining Implementation Plan

RequestFeedback = true

> Canonical execution plan: `docs/superpowers/plans/2026-06-03-bamboo-variable-streamlining.md`
>
> This file exists only as a compatibility checkpoint for repository-local planning workflows. When using the Superpowers workflow, the canonical implementation plan for execution and review is the Superpowers plan above.

## What will change and why

Remove `planUrl` and suite-level `buildUrl` from Bamboo suite mappings because both are redundant with `BAMBOO_BASE_URL` and `planKey`. Keep run-level Bamboo `buildUrl` on test-run build records because it represents runtime execution data and remains useful for future multi-tenant support.

## Files to modify

- `backend/src/database/migrations/<new migration>.ts`
  Drop `planUrl` and `buildUrl` from `test_suite_bamboo_plans`.

- `backend/src/test-suites/test-suite-bamboo-plan.entity.ts`
  Remove suite-level URL columns from the entity.

- `backend/src/test-suites/dto/upsert-test-suite-bamboo-plan.dto.ts`
  Remove `planUrl` and `buildUrl` from the request contract.

- `backend/src/test-suites/test-suites.service.ts`
  Stop reading and writing the removed fields.

- `shared/src/index.ts`
  Remove the two fields from `TestSuiteBambooPlan`.

- `frontend/src/lib/api/test-suite-plans.ts`
  Remove the two fields from create/update payload types.

- `frontend/src/lib/api/test-suite-plans.test.ts`
  Update API payload expectations.

- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
  Remove the two Bamboo URL inputs and simplify plan draft state.

- `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.test.tsx`
  Update test fixtures and assertions for the simplified form.

- `docs/backend/modules/test-suites.md`
  Update documented Bamboo plan schema.

- `backend/openapi.yaml`
  Remove stale Bamboo plan schema fields if this file is maintained manually in-repo.

## Files to review for test impact

- `backend/src/test-runs/test-runs.service.spec.ts`
- `frontend/src/components/test-runs/TestRunDetail.test.tsx`

These should stay functionally unchanged because they target run-level Bamboo build data, not suite-level config.

## Trade-offs

- Direct removal keeps the contract clean now, but it is a breaking internal API change.
- Keeping run-level `buildUrl` avoids overfitting to the current single-tenant assumption.

## Open questions

- Whether `backend/openapi.yaml` is generated or manually maintained during feature work. If manual, it should be updated in the same change set. If generated, regenerate it as part of verification instead of hand-editing.
