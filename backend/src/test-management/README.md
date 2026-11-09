# Test Management

TestManagementModule owns tags, projects, folders, suites/workflows, case CRUD,
embedded/root creation, search/anomaly checks, metadata/tag/order/reference commands
and public catalog capabilities. The backup module owns the archive, restore
transaction, API, and scheduled executor. Execution and Intelligence register
backup participants through the public registry at application composition.
Execution captures plain snapshots with an opaque
transaction scope. Its overview evidence and Intelligence post-commit enrichment
are registered through catalog contracts without reverse dependencies. Coverage capture/history and health orchestration are also slices. Cucumber import
and job-plan configuration remain active legacy operations. Scheduler adapter/bootstrap
wiring and joined health evidence retain explicit migration gates.

Use public Identity scope/authorization contracts. New operations belong in named feature slices;
shared catalog concepts belong in domain/ only when actually reused. Do not add more methods to
legacy catch-all services.

See ../../../docs/architecture/arch-02-04-progress.md for current migration status.
