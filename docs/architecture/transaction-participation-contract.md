# Opaque transaction participation

Execution already owns transactions that lock execution/configuration rows and read
catalog definitions before saving immutable snapshots. Moving those catalog reads to
another connection would change their visibility and failure boundary. The public
catalog capability therefore accepts an optional opaque DatabaseTransactionScope.

Platform captures a token only during an existing DataSource.transaction callback.
The coordinator passes current() to a synchronous owner capability. The owner uses
within(scope, work) around its own persistence work. The work callback receives no
manager, query runner, repository or SQL API. Public capabilities return plain data.

The private TypeORM adapter binds only explicitly scoped owner work to the captured
runner. Repository/query-builder release calls borrow a lease; they cannot commit,
roll back, start another transaction or release the original connection. Scope tokens
expire when the coordinating callback finishes. Forged, expired and foreign-operation
tokens fail closed. Async-local state separates concurrent coordinators. Explicitly
unscoped calls clear participant routing and keep their former independent behavior.

The adapter preserves unscoped DataSource behavior and restores its hooks on shutdown.
It does not capture arbitrary EntityManager.transaction or manually managed runners;
operations using those mechanisms must remain intact until their own integration is
verified. It does not provide a universal transaction orchestrator, change isolation
or move locks. Scoped callbacks must be awaited within the original transaction.

PostgreSQL evidence: platform/database/transaction-scopes.postgres.spec.ts verifies
connection identity, rollback of participant writes, repeatable-read visibility,
lock lifetime, concurrent isolation and token/control failures. The compiled catalog
contract suite additionally exercises the actual owner queries against all production
migrations, including same-snapshot reads and uncommitted coordinator updates.
