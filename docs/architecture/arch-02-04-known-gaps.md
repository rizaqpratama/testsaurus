# ARCH-02–04 compatibility and remaining limitations

The November 5 repairs implement the remaining Identity and catalog consumer
contracts identified in the [completion audit](arch-02-04-completion-audit.md).
Runtime Identity/catalog access in backup, audit, execution, intelligence, dashboards,
review, and automation-health now uses owner capabilities. The context graph has
zero cycles. Exact TypeORM metadata and legacy Nest composition exceptions remain;
they do not authorize runtime foreign repository access.

## Work owned by later architecture issues

D-01 dashboard/review orchestration, D-02 backup orchestration, and D-03 audit
persistence/delivery remain whole pending ARCH-07 relocation. Their Identity and
catalog participants now own their reads/writes and borrow the coordinator's opaque
transaction scope. See the [dashboard/review](catalog-dashboard-review-contract.md),
[backup](catalog-backup-participant-contract.md),
[health evidence](automation-health-evidence-contract.md), and
[Identity](identity-directory-consumer-contract.md) contracts. Completing #163–165
does not complete the Execution, Intelligence, Platform, or final composition
workstreams #166–169.

Review and dashboard composition materializes plain candidate sets before applying
execution evidence. The sets are not truncated, preserving behavior; very large
projects may need owner-side paging or a measured read-model optimization. Semantic
search already pages owner candidates in bounded groups of 1,000 while preserving
the global result pool. No new performance benchmark is claimed.

## Cucumber schema compatibility

`RepairCucumberMigrationSkips1793600000000` reconciles the released singular table
with the plural entity table, including dual-table installations. Conflicting,
orphaned, duplicate and oversized data blocks the migration for explicit resolution.
Merged and subsequent writes cannot be safely reconstructed by an automatic down.
See the [repair procedure](cucumber-skip-schema-repair.md).

Migration validation used disposable databases. The existing local dev watcher also
automatically applied the registered repair; this was confirmed read-only. No
production database was accessed. The final release-base startup comparison allows
only the declared migration addition and fresh-database table rename.

## Checkout and validation details

This checkout uses Node 24 and Yarn 4 through Corepack; older issue examples that
mention npm do not match its package-manager configuration. Backend/frontend scope
values remain compatible; the existing backend-only AI_CHAT scope is still absent
from the frontend picker. Interactive provider login/callback/refresh and arbitrary
external integration workflows are outside the focused browser gates.

The nine previously reproduced frontend assertion failures are fixed: the full
frontend suite passes 1,885 tests (seven existing skips). Backend passes 1,155 tests;
20 disposable PostgreSQL suites pass 151 tests. Architecture passes 782 files,
30 positive/negative fixtures and zero context cycles. The committed release-base
startup comparison passes all 237 routes, exact OpenAPI, auth, storage, schema,
scheduler registration and restart checks.

The complete production build requires a 4 GiB Node heap for the existing MCP
compiler workload; CI sets that allocation explicitly. Default-heap MCP commands
can exhaust approximately 2 GiB. No compiler-check bypass was added by this
migration. Backend/frontend/shared typechecks pass. The optional MCP typecheck at
4 GiB was stopped after ten minutes without a result; full root typechecking is
not claimed. MCP sources are unchanged. All 18 final production browser gates pass at `f360588`; evidence is recorded in
the completion audit.

GitHub Node CI passes at `f360588` (run 41962963191), including the complete
production build and workspace tests. Vercel reported “Deployment was blocked” at
earlier checkpoints. That external status has not been bypassed or changed;
deployment and code CI are separate checks.
