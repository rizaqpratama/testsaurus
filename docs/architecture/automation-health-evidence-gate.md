# Deferred joined automation-health evidence (D-03 / ARCH-04–05)

Test Management owns the scheduled decision to mark an automated catalog case stale.
RunAutomationHealthCheckUseCase now performs that decision and calls its own catalog
write contract. It preserves rechecking the current classification, independent case
updates, partial-failure counts, actor metadata and the scheduler's existing error type.

The existing read model combines three owners in each SQL statement: catalog case
state/creation time, Execution's GitHub history/results and D-03 audit transitions.
Its owner contracts are not ready to replace that join without changing visibility.
Keep the original statements in `automation-health-check/automation-health-check.sql.ts`
and the thin `automation-health-evidence.adapter.ts` legacy island. The domain's
AutomationHealthEvidence port supplies only counts and IDs; it is a transitional
composition seam, not approval for new foreign queries or a permanent ownership claim.

The exact retained population is active, non-embedded, auto-classified cases in projects
with an automated GitHub execution. Unlike the separate coverage definition, this
population has no priority restriction. A case is stale only when the latest qualifying
execution, transition to auto, and creation time are all older than the inactivity
cutoff. Skipped executions do not reset that clock. The default remains 14 days.

Count and stale-ID reads remain two sequential independent statements, as before.
No transaction, new snapshot guarantee or partial-update atomicity was added. Each
joined predicate remains in a single original SQL statement. Catalog updates still
recheck the classification after candidate selection and publish their existing audit
and cache effects per successful case.

Removal owners: ARCH-04 with ARCH-05 and D-03/ARCH-07. Replace this island only after
catalog eligibility, execution evidence and audit-transition read contracts preserve
the original joined statement's consistency and predicate semantics. Preserve the
whole legacy query until that contract is verified; do not broaden this exception.

PostgreSQL contract evidence covers eligible/excluded populations, recent execution,
skipped results, recent auto transitions, creation grace periods, low priority cases,
projects without GitHub evidence, and the subsequent catalog mutation/audit flow.
