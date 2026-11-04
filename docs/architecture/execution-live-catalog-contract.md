# Execution live catalog projections

Execution no longer hydrates catalog cases, folders or workflows through
`TestRunsService` repository relations. `ExecutionCatalogFacade.liveDefinitions`
and `workflowDefinitions` return plain owner projections; existing `workflow`
lookup supplies individual definitions. Execution owns item/run selection, status,
snapshots, artifacts and dispatch state. Management owns all catalog persistence.

Each item query preserves the original folder ancestor depth (zero or two parents).
The returned columns, dates, nullable relations and JSON shape match the previous
ORM relation load. Missing definitions produce null relations. Frozen execution
titles/content are not replaced with live values. The legacy entity relation
annotations remain solely for TypeORM metadata and the established Swagger schema;
they do not authorize repository joins. Plain projections are assigned at the
Execution response boundary, without constructing foreign entity instances.

Splitting the old join into independent reads would weaken its visibility guarantee.
Execution now coordinates a short repeatable-read snapshot around the local row and
catalog projection reads, borrowing an existing opaque transaction scope when one
already exists. Subsequent item mutations and external calls retain their existing
transaction boundaries. Run/workflow response assembly uses the same pattern;
workflow lookups for lists are batched rather than one query per run.

This intentionally adds read transactions to formerly untransactional joined reads,
as documented for audit actor projection. It preserves a response's consistency and
does not introduce independent participant commits, SQL fragments or repository
handles in public APIs. Other independently queried configuration data remains on
its existing capabilities; no new global transaction is claimed for all dispatch work.

PostgreSQL tests compare the old relation JSON with the plain projection at both
ancestor depths, exercise the actual executable-item resolver during a concurrent
catalog edit, verify frozen content and missing-item behavior, and retain the
existing transaction/lock/snapshot contract suites. Consumer unit tests continue
to verify run and execution routing separately from these persistence guarantees.
