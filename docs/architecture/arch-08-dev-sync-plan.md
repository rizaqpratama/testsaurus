# Bring dev (#214 Trash, #234) into the hexagonal backend

Branch: `refactor/arch-08-app-module-compliance` (worktree
`/Users/ekkisyam/Workspace/qa/qax/testsaurus-arch-08`). Source: `origin/dev` at
`db640e46`. Fork point: `a57314e2`.

`dev` was built on the old flat modules (`test-cases/`, `test-runs/`, `folders/`,
`review/`, `dashboards/`, `project-backups/`, `ai-chat/`, `embedding/`, `database/`).
Those paths no longer exist here. **Do a real `git merge origin/dev`** so dev
counts as merged and the later release-to-dev merge does not conflict again.
Resolve every backend conflict by **porting the change into the owning
context's slices**, not by restoring the old files.

## What dev brings

| Change | Commits |
| --- | --- |
| #214 recoverable test case deletion (Trash) | `d47dc60a`, `4a239a97`, `785a4806`, `0ced61c6` |
| #234 test-runs list payload (`summary` per run/execution, items omitted) | `86563865` |
| Build fix: `vitest.postgres.config.mts` excluded from the nest build tsconfig | `9b4e1e4c` |

Agreed #214 behavior (do not change it):
- Soft delete (`deletedAt`), 30 days in Trash, then a daily purge job.
- Deleting never blocks running tests. The case leaves *future* scope
  (configured cases, outline selections, job layout assignments), and past
  builds keep their history.
- A job emptied by deletion is skipped with a warning, never run as "all".
- Typed confirmation is required when the case appears in any run, and the server
  rechecks `confirm`. Embedded scenarios used by other cases need it too.
- Folder delete trashes the cases and records the folder path; restore
  recreates missing folders.
- Restore never re-adds scope automatically. The removed scope is shown for an
  explicit pending-scope/resolve-scope review.

## Merge mechanics (measured with a trial merge)

- **Frontend, `shared/`, docs (36 files): merge cleanly.** Keep them as dev has
  them.
- **30 backend conflicts:**
  - 10 deleted-here/modified-there (`DU`),
  - 8 added-there into rename-detected paths (`UA`, for example
    `test-management/domain/test-case-trash.service.ts`),
  - 12 both-modified (`UU`).

  Delete every resurrected flat-root file (`backend/src/test-cases/**`,
  `test-runs/**`, `folders/**`, `review/**`, `project-backups/**` and so on).
  The architecture checks reject them anyway.
- **7 backend files auto-merged without conflict. Review each; at least two are wrong:**
  - `backend/test/fixtures/legacy-automation-health-query.ts` received dev's
    `automation-health-check.sql.ts` change. It is a frozen historical fixture:
    revert it there and apply the change to the live health query in
    `test-management` instead.
  - `backend/test/test-run-operations.spec.ts` received dev's
    `test-runs.service.spec.ts` changes. Port those cases to the slices they
    exercise.
  - The others: `test-run-item.entity.ts`, `test-case-search.sql.ts`,
    `tsconfig*.json` and `vitest.postgres.config.mts` (add/add). Check that
    they fit this branch.

## Target design

| Context | Owns |
| --- | --- |
| Test Management | `TestCase.deletedAt` and the trash metadata columns. Slices: `get-test-case-delete-impact`, `trash-test-cases`, `list-trashed-test-cases`, `restore-trashed-test-cases`, `purge-trashed-test-cases`, `get-folder-delete-impact`, `get-embedded-scenario-step-source`. Delete-test-case and delete-folder now trash. Folder path capture and restore-time folder recreation. The purge executor and schedule bootstrap go in `adapters/`, like the backup and coverage executors. Catalog reads exclude trashed cases: search SQL, automation-health SQL, and the public facades used by review, dashboards, coverage, Intelligence and backups |
| Test Execution | The `test_case_trash_removals` entity, in `test-execution/domain`. Removing cases from future scope and recording each removal. Restore-scope slices `list-pending-trash-scope` (route `.../trash/pending-scope`) and `resolve-trash-scope` (route `.../trash/resolve-scope`). The run-screen removed-scope data (dev's `loadScopeRemovals`). Trashed embedded scenarios still expand for in-flight results. An emptied job is skipped with a warning. #234 summaries in the run list and get-run slices |
| Between them | A Management public registry, `TestCaseTrashParticipants`, with the same pattern as `ProjectBackupParticipants`. Execution registers from its own module: `referencedCases(scope, projectId, caseIds)` for the impact check, `removeFromFutureScope(scope, projectId, caseIds, trashBatchId)` and `purgeCases(scope, caseIds)`. Both run inside Platform's opaque `DatabaseTransactionScope`, so trashing stays one atomic transaction. Management must not import Execution |
| Identity | The new audit action types (dev's `audit-log.entity.ts` change). Write audit through the existing Identity sink, transactionally where dev wrote it inside the transaction |
| Intelligence | Exclude trashed cases in chat tools, coverage-pipeline nodes, embedding and semantic search, through Management public contracts or the SQL Intelligence already owns |
| Platform | Both migrations into `platform/database/migrations/`, **names unchanged** (see below), plus the registry entry for the removals entity |

Every route must keep dev's exact method, path, auth and scope metadata, DTO
validation, status codes and response shape, because dev's frontend calls them
as-is:
- `POST projects/:projectId/test-cases/delete-impact`
- `POST|GET projects/:projectId/test-cases/trash`
- `POST .../trash/restore`, `.../trash/pending-scope`, `.../trash/resolve-scope`, `.../trash/purge`
- `GET projects/:projectId/embedded-scenarios/step-source`
- `GET folders/:id/delete-impact`
- the changed test-case and folder delete semantics

Keep dev's transaction boundaries, locks, caching (`afterMutation`) and
failure behavior.

## Decisions (approved by the project owner, 2026-11-10)

1. **Migrations keep their names:** `1793600000000-AddTestCaseTrash` and
   `1793600000001-IndexTrashRemovalsByRun`. `1793600000000` collides with this
   branch's `1793600000000-RepairCucumberMigrationSkips`. They touch different
   tables, and renaming would re-run a migration a dev database may already
   have applied. Register both in the migration list. Leave `cucumber-migration-skips` and Trash
   order as the registry array gives it, and note the clash in the progress doc.
2. **One new architecture exception is approved:** the central entity-registry
   import of the removals entity (72 to 73). Anything beyond that one entry is
   not pre-approved. Avoid it, or stop and report.
3. **Execution owns `test_case_trash_removals`.**

## Validation gates

- `yarn workspace testsaurus-backend architecture:check` and `test:architecture`.
- Backend `typecheck` and `build`, and the unit suite. Run
  `yarn workspace @testsaurus/shared build` first.
- Dev's `test-case-trash.postgres.spec.ts` (412 lines) ported to the new
  structure, passing on a disposable PostgreSQL. Also run the existing
  PostgreSQL suites: backup, review, dashboards, catalog.
- Frontend tests and typecheck, because dev's frontend files are merged.
- `backend/scripts/validate-arch01-startup.cjs`. Note that it compares exact
  routes, so expect differences against `b442e61e`.
  - Compare the merge commit's route list to the union of `b442e61e`'s routes
    and dev's new routes.
  - Report every added or removed route explicitly.
- `e2e/` with Docker, including the catalog, test-run and backup specs.
  Existing failures: J18 invalid-ZIP returns 500. The `semantic-catalog` and
  `execution-catalog` PostgreSQL specs use stale `dist` paths.
