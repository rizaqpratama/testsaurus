# D-05 project composition

Test Management owns project lifecycle, catalog statistics and the project overview
response. Identity supplies membership IDs for project listing through its public
facade; Management selects and orders only its own projects. The existing per-user
cache, generation invalidation and super-admin listing behavior remain unchanged.
An empty membership set produces a cached empty result without an invalid IN query.

Execution already consumes Management definitions. To avoid a reverse dependency,
Management publishes ProjectExecutionOverviewRegistry. Execution's root composition
registers its GetProjectExecutionOverviewUseCase once. The supplier returns only the
existing shared API data for run counts, recent runs, finished-execution pass rates
and workload. Missing or duplicate suppliers fail explicitly. Management has no
Execution module, entity, repository or raw execution SQL dependency in this view.

The existing aggregate ran independent queries concurrently without a transaction.
Both owners retain those queries and their numeric/date conversions. The latest five
finished executions still count leaf results only, reverse for chart order, and
exclude unfinished executions. Catalog coverage populations and live recalculation
remain unchanged. No new snapshot-consistency promise or stats cache is introduced.

Project creation retains its existing project-save then default-suite-save sequence;
this migration does not claim it was atomic. Deletion preserves database cascades and
existing FK behavior. The default suite, row/table relationships and migration history
are unchanged. Job-plan configuration and its Execution dispatch contract remain a
separate part of D-05, pending the remaining catalog migration.

Evidence includes the existing project PostgreSQL aggregate assertions, now executing
the two owner queries through the registry, plus missing/duplicate registration and
empty-membership tests. The root composition test initializes the actual context
modules to catch duplicate registration and dependency cycles.

The remaining configuration/dispatch decision is now recorded in
[job-plan-dispatch-contract.md](job-plan-dispatch-contract.md): the existing pure
format rules belong to Management; Execution retains ref compilation and runtime
state. GitHub catalog discovery is owned by Management, and its branch capability is
public for Execution's configuration editor. There is no separate persisted plan
module to migrate in this checkout.
