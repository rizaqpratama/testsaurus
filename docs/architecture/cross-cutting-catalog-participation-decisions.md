# D-01–D-03: catalog and Identity participation decisions

Status: selected for ARCH-02–04 completion (November 5). This record resolves the
participant boundaries used by this migration. It does not relocate the broader
legacy workflows or complete ARCH-07.

| Gate | Selected ownership and direction | Atomicity / consistency evidence |
| --- | --- | --- |
| D-01 dashboard/review | The existing business coordinators retain layout, metric composition, review membership, revisions and audit orchestration pending ARCH-07. Management owns case filters/source definitions, coverage writes and project locks; Identity owns access policy. Coordinators consume plain owner capabilities. Management does not import Execution to implement these consumers. | Same project write lock for dashboard, measurement selection and build exclusion changes; same repeatable-read metric/review snapshot; promotion locks catalog case then run/membership and commits coverage plus audit together. |
| D-02 project backups | The existing project-backup business coordinator retains archive/storage orchestration pending ARCH-07. Identity owns member/contact export/restore; Management owns catalog/project export/restore and ID mapping. Execution/Intelligence participant relocation remains their workstreams. No whole workflow is assigned to Platform. | Original single restore transaction, deletion and FK order, ID remapping, late rollback, new-object compensation and post-commit tasks; database export projections share one read snapshot while storage reads stay outside it. |
| D-03 audit/health | Audit retains event persistence and best-effort versus transactional delivery pending ARCH-07. Identity owns actor lookup; Audit owns became-auto timestamps; Execution owns GitHub activity; Management owns health eligibility and mutations. Application composition registers plain activity readers. Platform supplies only generic transaction/crypto/task mechanics. | Full non-secret actor response/cache compatibility; transactional audit stays with coordinator commit; each old joined health read becomes owner reads on one borrowed repeatable-read scope, preserving microseconds and cutoff policy. |

The remaining implementation graph is acyclic: legacy coordinators call Identity /
Management public contracts; Execution consumes Management public contracts;
application composition registers Execution and Audit readers with Management's
registry. Registration introduces no Management import of Execution or Audit private
implementations. No public contract exposes SQL, entities, repositories or managers.

Full dashboard/review ownership relocation, backup workflow relocation, and Audit
sink/query/delivery reorganization remain explicitly accountable to ARCH-07 and its
listed context owners. This decision does not treat those broader gates as closed or
permit future consumers to restore private data access. The architecture convention
map and exact temporary metadata/composition exceptions remain authoritative.

Detailed contracts and PostgreSQL evidence:
[dashboard/review](catalog-dashboard-review-contract.md),
[backup](catalog-backup-participant-contract.md),
[Identity](identity-directory-consumer-contract.md),
[health](automation-health-evidence-contract.md).
