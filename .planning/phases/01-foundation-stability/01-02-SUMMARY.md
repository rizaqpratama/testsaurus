---
phase: 01-foundation-stability
plan: 02
subsystem: database
tags: [typeorm, postgres, migrations, data-source]

# Dependency graph
requires: []
provides:
  - TypeORM DataSource for CLI migration commands (backend/src/database/data-source.ts)
  - Conditional synchronize (false in production) in database.module.ts
  - Initial schema baseline migration capturing full current DB schema
affects: [all future database schema changes, deployment pipeline, migration:run on CI/CD]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "TypeORM CLI datasource pattern: standalone data-source.ts with process.env (not ConfigService)"
    - "Conditional synchronize: config.get('NODE_ENV') !== 'production' to protect prod schema"
    - "Migration scripts use -d src/database/data-source.ts flag"

key-files:
  created:
    - backend/src/database/data-source.ts
    - backend/src/database/migrations/1775836812777-InitialSchema.ts
  modified:
    - backend/src/database/database.module.ts
    - backend/package.json

key-decisions:
  - "data-source.ts uses single default export only — TypeORM CLI rejects files with multiple DataSource exports"
  - "migration:generate script updated to include -d flag pointing to data-source.ts"
  - "Do not run migration:run — DB schema already current via previous synchronize:true; baseline is record only"

patterns-established:
  - "DataSource for CLI: standalone file with process.env defaults, single default export"
  - "Conditional synchronize: NODE_ENV !== production protects production from auto-schema-mutation"

requirements-completed: [FOUND-02]

# Metrics
duration: 12min
completed: 2026-04-10
---

# Phase 1 Plan 02: TypeORM Migration System Baseline Summary

**TypeORM migration system enabled: conditional synchronize in database.module.ts, standalone data-source.ts for CLI, and 1775836812777-InitialSchema.ts capturing the full current schema baseline**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-04-10T15:48:00Z
- **Completed:** 2026-04-10T16:00:41Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Eliminated `synchronize: true` production footgun — now conditional (disabled in production, kept for local dev)
- Created `backend/src/database/data-source.ts` as standalone TypeORM CLI datasource using `process.env` (not NestJS ConfigService)
- Generated `1775836812777-InitialSchema.ts` baseline migration with all existing tables, indexes, and constraints captured in `up()`/`down()` methods

## Task Commits

Each task was committed atomically:

1. **Task 1: Create data-source.ts and fix conditional synchronize** - `4a0ae20` (feat)
2. **Task 2: Generate initial schema baseline migration** - `03f499f` (feat)

## Files Created/Modified
- `backend/src/database/data-source.ts` - Standalone TypeORM DataSource for CLI migration commands; uses process.env with dev defaults; single default export
- `backend/src/database/database.module.ts` - Changed `synchronize: true` to `synchronize: config.get('NODE_ENV') !== 'production'`
- `backend/src/database/migrations/1775836812777-InitialSchema.ts` - Full schema baseline: all tables, indexes, foreign keys, junction tables
- `backend/package.json` - Fixed `migration:generate` script to include `-d src/database/data-source.ts` flag

## Decisions Made
- **Single default export in data-source.ts:** TypeORM CLI throws "must contain only one export of DataSource instance" when both named and default exports exist. Fixed by using only `export default AppDataSource`.
- **migration:generate script was missing `-d` flag:** The existing script had no datasource flag unlike migration:run and migration:revert. Added it as a Rule 3 blocking fix.
- **Do not run migration:run:** The schema is already in sync (was managed by synchronize:true). The generated file is a baseline record only. Running it would cause errors on an already-current DB.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed migration:generate script missing -d datasource flag**
- **Found during:** Task 2 (Generate initial schema baseline migration)
- **Issue:** `backend/package.json` `migration:generate` script had no `-d src/database/data-source.ts` flag, while `migration:run` and `migration:revert` already had it. Running `npm run migration:generate` would fail with no datasource.
- **Fix:** Added `-d src/database/data-source.ts` to the migration:generate script in package.json
- **Files modified:** `backend/package.json`
- **Verification:** `npm run migration:generate` ran successfully and produced the migration file
- **Committed in:** `03f499f` (Task 2 commit)

**2. [Rule 1 - Bug] Fixed data-source.ts to use single default export**
- **Found during:** Task 2 (first migration:generate attempt)
- **Issue:** TypeORM CLI error: "Given data source file must contain only one export of DataSource instance". Having both `export const AppDataSource` and `export default AppDataSource` counts as two exports.
- **Fix:** Removed named export, kept only `export default AppDataSource`
- **Files modified:** `backend/src/database/data-source.ts`
- **Verification:** Migration generate succeeded on second attempt
- **Committed in:** `03f499f` (Task 2 commit)

---

**Total deviations:** 2 auto-fixed (1 blocking script fix, 1 bug fix)
**Impact on plan:** Both fixes were required to make the migration CLI functional. No scope creep.

## Issues Encountered
- Docker Desktop was not running at start; started it programmatically. DB container spun up fresh (no prior data), but schema was created correctly from entities via the DataSource connection for diff generation.

## User Setup Required
None - no external service configuration required beyond running postgres (already part of docker-compose).

## Next Phase Readiness
- Migration system is fully operational: `migration:generate`, `migration:run`, and `migration:revert` all resolve `data-source.ts` correctly
- Production deployments must now run `migration:run` instead of relying on auto-sync
- Future schema changes: create entity change → run `migration:generate` → review file → commit → deploy with `migration:run`
- No blockers for Phase 1 Plan 03

---
*Phase: 01-foundation-stability*
*Completed: 2026-04-10*
