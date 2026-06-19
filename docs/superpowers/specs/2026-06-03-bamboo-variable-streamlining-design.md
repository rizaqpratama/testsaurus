# Bamboo Variable Streamlining Design

Date: 2026-06-03

## Summary

Remove `planUrl` and suite-level `buildUrl` from Bamboo plan mappings. Keep Bamboo suite mappings focused on stable identifiers only, and keep runtime Bamboo build data on test-run Bamboo build records.

This is a direct removal. There is no compatibility layer and no staged deprecation because the fields are not used in production and the Bamboo design has shifted toward test-run to Bamboo build mapping.

## Goals

- Remove redundant Bamboo suite configuration.
- Keep the Bamboo suite mapping model minimal and stable.
- Preserve current Bamboo run/build behavior.
- Reduce UI, DTO, and type surface area.

## Non-Goals

- Changing Bamboo queueing behavior.
- Removing run-level `buildUrl` from test-run Bamboo build records.
- Adding multi-tenant Bamboo routing.
- Changing Bamboo auth or ingest behavior.

## Current Problem

The suite-level Bamboo plan model currently stores:

- `name`
- `planKey`
- `planUrl`
- `buildUrl`
- `isDefault`

For the current Bamboo deployment, both URLs are derivable:

- Plan URL: `BAMBOO_BASE_URL + /browse/{planKey}`
- Build URL: `BAMBOO_BASE_URL + /browse/{planKey}-{buildNumber}`

Queueing and runtime execution already rely on `planKey` and test-run Bamboo build records rather than the stored suite-level URLs. That makes `planUrl` and suite-level `buildUrl` redundant configuration.

## Decisions

### 1. Remove suite-level Bamboo URL fields

Remove these fields from the Bamboo suite mapping model:

- `planUrl`
- suite-level `buildUrl`

Keep these fields:

- `name`
- `planKey`
- `isDefault`

### 2. Keep run-level Bamboo `buildUrl`

Do not remove `buildUrl` from test-run Bamboo build records.

Reason:

- It reflects runtime execution data rather than configuration.
- It is already part of the current run detail behavior.
- It is safer for future multi-tenant Bamboo support, where host derivation may no longer be globally stable.

### 3. Use direct removal

Apply the contract and schema change immediately:

- Drop DB columns.
- Remove DTO fields.
- Remove API fields.
- Remove UI inputs.
- Remove type references.

No backward-compat behavior will be added.

## Target Design

### Backend data model

`TestSuiteBambooPlan` becomes:

- `id`
- `suiteId`
- `name`
- `planKey`
- `isDefault`
- `createdAt`
- `updatedAt`

The database table `test_suite_bamboo_plans` will no longer contain:

- `planUrl`
- `buildUrl`

### Backend API contract

`UpsertTestSuiteBambooPlanDto` accepts:

- `name`
- `planKey`
- optional `isDefault`

It no longer accepts:

- `planUrl`
- `buildUrl`

Responses for Bamboo suite mappings no longer include those removed fields.

### Frontend contract

Frontend and shared types for `TestSuiteBambooPlan` no longer expose:

- `planUrl`
- `buildUrl`

The Bamboo suite settings form only captures:

- `name`
- `planKey`
- `isDefault`

### Runtime behavior

No Bamboo queueing logic changes.

No Bamboo ingest changes.

No run-detail link behavior changes for executed Bamboo builds. Run detail continues to use the run-level Bamboo build record, including persisted `buildUrl` when present.

## Derived URL Rule

If a plan-level Bamboo link is needed in the future, it should be derived from:

- `BAMBOO_BASE_URL`
- `planKey`

using:

`{BAMBOO_BASE_URL}/browse/{planKey}`

This design does not require plan URLs to be precomputed or stored.

## Implementation Scope

### Database

- Add a migration that drops `planUrl` and `buildUrl` from `test_suite_bamboo_plans`.

### Backend

- Remove the two columns from `TestSuiteBambooPlan`.
- Remove the two fields from `UpsertTestSuiteBambooPlanDto`.
- Remove create/update service logic that reads or writes them.
- Update tests that assert Bamboo plan payload or entity shape.

### Frontend

- Remove Bamboo plan URL inputs from project settings.
- Remove API client support for `planUrl` and `buildUrl` in create/update requests.
- Update related tests.

### Docs

- Update Bamboo plan documentation to reflect the reduced model.

## Risks

### Stale contract references

Tests, docs, or shared types may still reference the removed fields.

Mitigation:

- Update backend tests, frontend tests, API client tests, and module docs in the same change.

### Hidden UI dependence

Some UI code may still assume those fields exist on Bamboo plan objects.

Mitigation:

- Update types first and let type errors drive cleanup.

## Testing Strategy

- Backend tests for Bamboo plan DTO/service behavior should validate only `name`, `planKey`, and `isDefault`.
- Frontend API tests should verify create/update payloads no longer contain removed fields.
- Frontend settings tests should verify the simplified Bamboo plan form.
- Existing Bamboo run/build tests should remain intact unless they explicitly reference removed suite fields.

## Acceptance Criteria

- `test_suite_bamboo_plans` no longer stores `planUrl` or suite-level `buildUrl`.
- Bamboo plan create/update APIs no longer accept or return those fields.
- Bamboo plan UI no longer shows inputs for those fields.
- Shared/frontend/backend types no longer include those fields for suite mappings.
- Existing Bamboo queue/run behavior continues to work through `planKey` and run-level Bamboo build data.
