# Catalog participation in dashboard and review workflows

The D-01 coordinators remain in `dashboards/`, `review/`, and
`automation-reporting/` pending their ARCH-07 relocation. Catalog storage and policy
belong to Test Management. `CatalogReviewFacade` publishes plain case selections,
health source definitions, filter counts, project locks, and review coverage writes.
It exports no entity, repository, manager, or SQL fragment.

Seven owner operations have slice-local `execute(input)` entry points. All require
an active opaque database scope. The coordinator retains transaction isolation,
commit, rollback, and ordering. No participant starts an independent transaction.

- Dashboard edits, build exclusions and automation measurement selection still acquire the project
  pessimistic write lock before reading or changing their local rows.
- Pie counts use the existing catalog search builder privately inside Management.
  All segments share the original repeatable-read snapshot.
- Health receives only current active, automated, non-embedded source definitions.
  The execution query joins those selected scenario identities and retains outline
  fingerprints, terminal-state policy, history bounds, and excluded-result counts.
- Failure trends receive project case IDs in that same read snapshot. Execution SQL
  still validates run/item consistency and excludes cases from another project.
- Review filters, tags, metadata, and literal title/reference search run in the
  catalog owner. The coordinator intersects those plain candidates with its existing
  run membership rules, counts, ordering, and pagination within one repeatable-read
  transaction. Preview contexts are bounded to the selected page.
- Promotion still locks each catalog case first, then holds qualifying run and
  membership locks. The owner performs the coverage update on the borrowed scope;
  the coordinator writes the audit row before committing. Audit failure rolls back
  coverage. Partial failure, retry, and post-commit cache behavior remain unchanged.

The disposable PostgreSQL suites construct real owner operations and runner leases,
including concurrent edits, run advancement, membership deletion, repeated
promotion, and failed-audit rollback. Import exceptions removed here covered runtime
catalog access; retained relation decorators remain metadata only.

The projected candidate sets are materialized in process before execution-side
composition. They have no truncation cap, preserving population and pagination;
large-project query/memory optimization remains a performance consideration, not a
change to selection policy. Wider dashboard and review relocation is ARCH-07 work.
