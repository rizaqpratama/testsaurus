# Test Management

TestManagementModule owns tags, projects, folders, suites/workflows, case CRUD,
embedded/root creation, search/anomaly checks, metadata/tag/order/reference commands
and public catalog capabilities. Project backups are one slice per operation
(list, create, delete, download, validate restore, restore); the archive format,
restore coordinator, creation and validation shared by those slices live in
domain/backup/, and the scheduled executor is an adapter over the same creation
path. Execution and Intelligence register their own backup participants from their
own modules, and this module registers Identity's audit reader for automation
health evidence. Execution captures plain snapshots with an opaque
transaction scope. Its overview evidence and Intelligence post-commit enrichment
are registered through catalog contracts without reverse dependencies. Coverage capture/history and health orchestration are also slices. Cucumber import
is a slice too. The coverage and automation-health executors, the automation-health
payload policy and the schedule bootstraps are registered directly in this module.

Use public Identity scope/authorization contracts. New operations belong in named feature slices;
shared catalog concepts belong in domain/ only when actually reused. Do not add catch-all services.

See ../../../docs/architecture/arch-08-progress.md for the final composition and remaining exceptions.
