# Issue #114: Automated Pipeline Result Writes and Draft Row Membership

## Goal

Allow an API-key-authenticated pipeline to report result fields for one selected
automated Scenario Outline row, while keeping automated results read-only for
JWT users. Keep row membership editable only on an untriggered automated
execution and frozen as soon as dispatch begins.

## Dependencies and branch base

- Work on `fix/114-automated-result-writes`, based on `dev` at `d57951b`.
- Issue #115 is merged and supplies flattened outline parent and child items
  plus execution-scoped `tcRefId` resolution.
- Issue #116 is merged by `d57951b` and supplies the execution-scoped row
  membership endpoints, pessimistic locking, the shared untriggered-execution
  predicate, membership preservation, and dispatch freezing. Extend those
  paths; do not introduce a parallel membership API.
- Preserve the generic `addItems` and `removeItem` behavior: they must continue
  to reject automated execution-history mutations. Automated row selection uses
  the execution-scoped #116 endpoints only.

## Locked API contracts

### Pipeline result reporting

```http
PATCH /api/v1/test-runs/:runId/executions/:executionId/items/by-tc-ref-id
X-API-Key: <project-scoped key>
Content-Type: application/json

{
  "tcRefId": "@REF#IDX",
  "executionStatus": "passed",
  "stepStatuses": [{ "index": 0, "status": "passed" }]
}
```

- Strip the optional leading `@` through the existing `normalizeTcRefId` path.
- Resolve exactly one item by `runId`, `executionId`, and normalized `tcRefId`.
- Return `404` when that row is absent or was deselected.
- Accept automated result fields only for an executable outline child and only
  when `req[API_KEY_AUTH_FLAG] === true`.
- Reject automated structural-parent result writes even for an API key; parent
  status remains derived from its selected children.
- Do not use a numeric child ID or `currentExecution` as a reporting handoff.

### Draft row membership

Use the #116 execution-scoped endpoints:

```http
POST   /api/v1/test-runs/:runId/executions/:executionId/outline-items
DELETE /api/v1/test-runs/:runId/executions/:executionId/outline-items/:itemId
```

- A row is identified for addition by canonical `REF#IDX` input.
- Addition creates the child and, if the #116 implementation no longer
  pre-creates empty parents, creates the matching structural parent first.
- Removal accepts only a child that belongs to the specified run and execution;
  it deselects that row without deleting or rewriting dispatched history.
- Run, execution, parent, child, snapshot reference, row index, and project
  ownership must agree.
- The execution must satisfy the shared #116 `isUntriggeredExecution` predicate
  under a pessimistic transaction lock. Otherwise return `409 Conflict` (or a
  consistent existing `400 Bad Request`) before any mutation.

## Implementation plan

1. **Introduce an explicit item-write authentication context.**
   Import `API_KEY_AUTH_FLAG` in `test-runs.controller.ts`, type the relevant
   request objects, and pass `{ isApiKey: req[API_KEY_AUTH_FLAG] === true }`
   through every item PATCH entry point into its service method. Keep the audit
   actor separate so an API-key-owned user is not mistaken for a JWT caller.

2. **Add the execution-scoped live-report DTO and route.**
   Add a DTO containing required `tcRefId` plus the existing update fields (or a
   composition that reuses their validators and Swagger metadata). Add the
   locked `by-tc-ref-id` controller route with `EXECUTE_TEST_RUNS` scope. Resolve
   by the explicit run and execution, never by `currentExecution`, then call the
   common update path with the API-key flag.

3. **Narrow `applyItemUpdate` instead of bypassing it.**
   Extend `updateItem`, `updateItemInRun`, the tc-ref update service method, and
   `applyItemUpdate` with the auth context. For automated runs:

   - if no `RESULT_FIELDS` are present, allow existing triage fields for JWT and
     API-key callers;
   - if result fields are present and the caller is not API-key authenticated,
     throw `403 Forbidden`;
   - if result fields target a structural outline parent, reject the write even
     for an API key;
   - otherwise permit the selected executable child update and retain normal
     validation, audit logging, child-to-parent status derivation, and summary
     calculation.

   Manual-run semantics stay unchanged, including manual parent bulk status
   updates.

4. **Keep generic membership mutation closed.**
   Retain the automated-run rejection in `addItems` and `removeItem`. Review the
   #116 row endpoints to ensure they alone provide the narrow exception, use the
   explicit execution ID, validate parent/child consistency, and perform the
   draft-state check while holding the execution lock.

5. **Close the merged #116 parent-creation gap without broadening membership.**
   The merged `addOutlineExecutionItem` locates the outline only through an
   existing structural parent and otherwise returns `404`. Extend its locked
   transaction to resolve the immutable execution snapshot by normalized source
   reference when the parent is absent, validate and expand that snapshot, then
   create the structural parent before creating the requested child. Preserve
   #116's retained-empty-parent behavior for the normal remove-last-row and
   re-add path.

6. **Document the integration contract.**
   Update `docs/backend/modules/test-runs.md` with the live PATCH route, API-key
   requirement, `tcRefId` normalization, child-only reporting boundary, 404 for
   deselected rows, and post-dispatch membership freeze. Update OpenAPI examples
   through DTO decorators rather than maintaining a second ad-hoc schema.

## Primary files

- `backend/src/test-runs/test-runs.controller.ts`
- `backend/src/test-runs/test-runs.service.ts`
- `backend/src/test-runs/dto/update-test-run-item.dto.ts`
- new live-report DTO under `backend/src/test-runs/dto/`
- `backend/src/test-runs/test-runs.controller.spec.ts`
- `backend/src/test-runs/test-runs.service.spec.ts`
- #116 row-membership tests (service-level and, where available, database/API)
- `docs/backend/modules/test-runs.md`

No entity or migration change should be required after #115/#116.

## Test matrix

### Result ownership

- API key + automated selected child + `executionStatus`: succeeds.
- API key + automated selected child + `stepStatuses`: succeeds.
- API key + automated child + mixed result and triage fields: succeeds and
  preserves validation/audit behavior.
- JWT + automated child + either result field: `403` and no save.
- JWT + automated child + `assignedTo`/`notes`: succeeds.
- API key + automated structural parent + result field: rejected.
- Manual JWT parent status update still applies to existing children.
- Live route normalizes `@REF#IDX`, scopes by both run and execution, and returns
  `404` for a wrong execution, missing row, or deselected row.
- Controller tests prove the raw request flag reaches each service entry point;
  service tests prove callers cannot spoof API-key permission through actor data.

### Membership ownership

- Automated untriggered execution can add a valid `REF#IDX` child.
- Adding is idempotent and creates or reuses the correct structural parent.
- Automated untriggered execution can remove only a child in the same run and
  execution; removing a final row follows the documented retained-parent
  invariant.
- A parent ID, normal item, wrong-run child, wrong-execution child, invalid row,
  or mismatched snapshot reference is rejected with no mutation.
- Pending, in-progress, completed, failed, or otherwise dispatched executions
  reject both add and remove under the lock.
- Generic automated `addItems` and `removeItem` remain rejected before and after
  dispatch.
- A failed post-freeze GitHub dispatch does not reopen row membership.

## Verification

Run focused tests first, then the backend release checks:

```bash
npm run test:backend -- --run backend/src/test-runs/test-runs.service.spec.ts
npm run test:backend -- --run backend/src/test-runs/test-runs.controller.spec.ts
npm run test:backend
npm run typecheck
npm run build:backend
git diff --check
graphify update .
```

If the repository test script does not forward Vitest paths in that form, run
the equivalent command from `backend/` with the two spec paths directly.

## Definition of done

- Pipeline callers report automated child results only through an API key and
  explicit run/execution/`tcRefId` identity.
- JWT users cannot write automated result fields but retain triage editing.
- Automated parents remain derived and cannot receive pipeline result patches.
- Row membership changes only through #116's draft execution API and cannot
  mutate a dispatched execution.
- Generic test-case membership and row-child membership remain separate.
- The complete test matrix passes on the #116-based branch.
