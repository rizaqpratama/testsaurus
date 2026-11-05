# Automation health evidence ownership

Test Management owns automated-case eligibility and stale-coverage transitions.
Execution owns GitHub project participation and qualifying execution timestamps.
Audit owns the timestamps at which a case became automated. Generic Platform owns
only the opaque transaction lease; it has no health policy.

`AutomationHealthEvidenceRegistry` accepts two plain-data readers. Application
composition registers the Execution and Audit public facades during provider
construction, before scheduler lifecycle hooks run. A missing or duplicate
registration fails closed. Management never imports either participant's private
implementation. The dependency graph remains acyclic.

The Management adapter opens a short repeatable-read transaction for each former
joined statement, or joins an existing coordinator scope. Owner readers borrow that
same connection and snapshot. The scanned count and stale selection remain separate
operations, as before; the subsequent per-case updates preserve their existing
retry, audit, and error behavior.

Execution retains the original automated-run, GitHub trigger, non-null finish time,
and qualifying item-status rules. It does not add a new project-consistency predicate
that would change historical evidence selection. Audit retains both the created-auto
and changed-to-auto branches, including the original second branch's action handling.
Management retains active/auto/non-embedded eligibility, GitHub project participation,
`GREATEST`/negative-infinity handling, strict inactivity cutoff, and ID ordering.

Activity timestamps cross the public boundary as PostgreSQL JSON strings, preserving
microseconds rather than truncating through JavaScript `Date`. Only owner-private SQL
casts these values. No SQL fragments, tables, repositories, or managers cross the
contract. The legacy cross-owner SQL exists solely as a frozen PostgreSQL test oracle.

The production PostgreSQL fixture compares old and new population/IDs in one snapshot,
checks both sides of the one-microsecond cutoff for catalog, execution, and audit data,
and commits a concurrent catalog edit between evidence reads. Wider Audit persistence,
delivery, and authorization relocation remains the D-03/ARCH-07 workstream; this
contract resolves the health consumer's evidence dependency without assigning those
business responsibilities to Platform.
