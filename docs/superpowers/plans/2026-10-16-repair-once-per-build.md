# One investigation per failed case per build

Status: implemented and verified on 16 October 2026.

Superseded by `2026-10-16-one-repair-investigation-per-build.md` after the user
clarified that a build must automatically include all failures in one investigation
and one report. This document records the earlier case-level implementation;
it is not the final intended workflow.

## Agreed behavior

Each execution item (including a distinct outline example) can belong to one
investigation in that build. A build can have multiple jobs, each covering up to
20 previously uncovered failures. Changing the selection, branch, source mode,
or scheduler/manual entry point does not reset eligibility. A new execution does.

For A+B followed by A+C, queue C only and link A to its existing report. When all
requested failures already have jobs, return an existing report without creating
a job. Coverage begins at queue time, so queued/running/terminal jobs all count.

Completed or stopped investigations cannot be manually restarted. Keep bounded
automatic lease recovery within the same job and saved-patch publication retries;
neither opens a fresh investigation. Local-agent prompts remain available.

## Implementation

1. Add a database reservation table with a unique execution/item key. Backfill
   saved failure snapshots, preferring a published/saved outcome when legacy jobs
   overlap. Preserve historical reports/PRs. Cancel overlapping queued/running
   legacy jobs instead of silently rewriting their saved scope.
2. Serialize queue requests on the execution row, filter reserved cases, and save
   job, reservations, and initial event in one transaction. Expose complete scoped
   coverage independently of the 50-job history limit. Return skipped-case
   references with queue responses, including all-covered requests.
3. Reject the old explicit investigation-retry endpoint and remove its UI/action
   guidance. Keep worker lease recovery and publication recovery unchanged.
4. Load coverage with the report list, exclude covered failures from selection,
   show “Already investigated” and direct report links, explain all-covered builds,
   and report partially skipped requests. Fail closed when coverage cannot load.
5. Verify concurrent overlaps, changed baselines, scheduler/manual overlap,
   terminal states, rollback, migration/backfill, >20-case batching, and a new
   execution. Check UI selection, stale requests, report navigation, and publication
   actions. Run focused tests/typechecks, browser checks, and graphify update.

## Deployment

Deploy the migration and backend/frontend together; old backends do not honor
case-level reservations. No worker rebuild is required for this rule. Rollback
removes reservations but does not restart jobs cancelled during backfill.

## Verification completed

- 156 backend tests passed, including 12 PostgreSQL tests for this rule. The
  disposable database was initialized with all 66 migrations. Concurrent overlaps,
  all-covered requests across multiple reports, source changes, every job status,
  45-case batches overlapping a manual selection, new builds, scoped coverage,
  transactional rollback, backfill, worker lease fencing, and migration rollback
  were exercised.
- 43 frontend tests passed, including covered-case exclusion, all-covered builds,
  coverage-load failure, a stale selection claimed by another request, and opening
  an original report beyond the recent-history limit. Publication recovery and
  existing report navigation remain covered by the regression suite.
- Shared build, backend/frontend typechecks, and `git diff --check` passed.
- Read-only browser verification on run 116/build 9 showed both failures disabled
  with “Already investigated” and links to repair #10, the all-covered explanation,
  and a disabled queue button. Historical reports and PR #17 remained available.
  No repairs, scenario reruns, or publications were started for verification.
- Graphify was updated. The disposable PostgreSQL container was removed after
  verification; the existing development database/report history was preserved.
