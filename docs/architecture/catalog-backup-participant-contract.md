# Catalog participation in project backup

The existing D-02 backup coordinator remains responsible for the whole workflow.
It consumes `CatalogBackupFacade` rather than catalog entities, repositories,
query helpers or SQL tables. Management owns project backup settings, catalog export,
catalog deletion, target-suite selection, folder/tag/case restore and workflow
reattachment. Identity owns contact/member participation. Other D-02 participants
retain their existing ownership until ARCH-07; this does not move backup policy
into Platform or declare object storage transactional.

## Write order and atomicity

The coordinator keeps its original `DataSource.transaction` and isolation. Catalog
operations borrow its active opaque scope. The order remains project update,
existing cross-context deletion, catalog deletion, member deletion, default-suite/
folder/tag preparation, generation profiles, cases, runs/items, dashboards/reporting,
knowledge, members, chat and audit. No participant commits independently.

Public ID maps contain only source/target integers. Folder parents, case/tag links,
configured run cases, outline parents, snapshot folders, dashboard selections and
audit references retain the existing remapping. Missing/default suite and workflow
file/name matching retain the previous fallback/order behavior. Folder/case names
use the same loose normalization; legacy sequence defaults and archive fields stay
unchanged. This is not an archive/schema redesign.

New object uploads keep the existing compensation list. A database-phase failure
rolls back all participant writes and deletes only those new objects. Knowledge
restoration/indexing remains after database commit. Existing post-commit and storage
limits are not turned into a claim of distributed atomicity.

## Read consistency and metadata

Database rows for export now use a short repeatable-read scope. Catalog exports,
workflow projections and Identity contacts share that scope; storage/content reads
remain outside it. This explicitly strengthens the previous independent database
reads while keeping file handling and archive format. Workflow relations formerly
hydrated through Execution are supplied by the owner capability in the same scope.
Global public context providers supply the capabilities; no new private module
exception is needed. Required entity FK/registration callbacks remain metadata only.

## Evidence

The PostgreSQL suite exercises the real ZIP build/load/restore path with folder
parents, tags, metadata, run-item snapshots, members/roles and a knowledge file. It
checks ID remapping and post-commit calls, then injects failure after Identity's
restore writes to verify rollback across participants and storage compensation.
It also checks active-scope enforcement and file/name workflow resolution. Existing
dashboard archive compatibility and privacy tests continue passing.
