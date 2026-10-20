# Continuous regression investigations

Agreed scope: investigations start when an opted-in execution's final failure
evidence is available, including manual, CI and scheduled regressions. Processing
continues all day. 09:00 Asia/Jakarta is a review snapshot, not a processing cutoff.
There is no missing/late-run inference for teams without an expected schedule.

## Implementation

- Cap each new execution investigation at 20 failed/error leaf cases, using the
  existing stable item order. Keep all failure snapshots for coverage and mark
  overflow cases uninvestigated. Never enqueue overflow automatically. QA fix
  preparation uses the same selected cases; historical reports remain readable.
- Run a configurable pool of isolated worker processes. Each slot owns its
  workspace, process runner, lease and cancellation boundary. Retain one pool
  lock per volume and bound shared provider concurrency/cooldowns.
- Retain PostgreSQL job claiming, with independent claims and lease fencing.
  Verify distinct jobs can run concurrently without duplicate claims or changes
  to initial read-only review and QA-requested publishing.
- Provide a project investigation overview with a rolling live view and a
  09:00 WIB cutoff view. Include opted-in runs with no received execution,
  regression/evidence pending, no failures, investigation pending, and saved
  reports. Do not equate absence with lateness or reproduce/validate scenarios.
- Test selected/overflow behavior, pool isolation/cancellation, shared provider
  controls, concurrent PostgreSQL claims, snapshot boundaries and UI coverage.

Deployment starts with two configurable worker slots. No real PR or paid
investigation is required for verification. Existing backend auto-queue remains
an operator-controlled flag; local production-dump records are not rewritten.

Status: implementation and targeted verification complete; local activation
approved for projects 1 and 2. The two-slot pool is deployed locally. Existing
queued jobs failed report generation before cutover; see
`docs/2026-10-20-continuous-investigations-verification.md` for the live limitation.
