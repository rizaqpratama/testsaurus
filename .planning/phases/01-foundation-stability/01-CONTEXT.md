# Phase 1: Foundation Stability - Context

**Gathered:** 2026-04-10
**Status:** Ready for planning

<domain>
## Phase Boundary

Fix the four critical production/infrastructure blockers so the codebase is safe to build on:
1. Frontend production build type export issue (`@/types`)
2. Replace TypeORM `synchronize:true` with database migrations
3. Fix `@testsaurus/shared` packaging for reliable backend build/test
4. Add rate limiting to AI generation and chat endpoints

Creating new features, refactoring business logic, or addressing other tech debt is out of scope for this phase.

</domain>

<decisions>
## Implementation Decisions

### Migration Transition (01-02)
- **D-01:** Disable `synchronize` only in production — keep `synchronize: true` when `NODE_ENV !== 'production'`. Developers retain auto-schema-sync locally; production is protected.
- **D-02:** Create `backend/src/database/data-source.ts` (required by existing migration scripts in `package.json`) with the full TypeORM DataSource config.
- **D-03:** Generate the initial migration from the current schema using `typeorm migration:generate` against the live database. This captures the full existing schema as the baseline migration.
- **D-04:** Migrations directory: `backend/src/database/migrations/` (already exists, currently empty).

### Rate Limiting (01-04)
- **D-05:** Apply throttling to AI endpoints only — `/ai-generation` and `/ai-chat` routes. Do not apply globally.
- **D-06:** Limit: 20 requests per 60 seconds per authenticated user.
- **D-07:** Identity key: authenticated user ID from the JWT (Auth0 user sub). Not IP-based — all requests are already authenticated via JwtAuthGuard.
- **D-08:** Install `@nestjs/throttler` and configure a custom `ThrottlerGuard` that extracts user ID from `request.user`.

### Shared Package Fix (01-03)
- **D-09:** Fix `shared/package.json`: add an `exports` field (`"." : { "import": "./dist/index.js", "require": "./dist/index.js" }`) and a `files` array (`["dist"]`) to ensure consumers always resolve built types.
- **D-10:** Update `frontend/src/types/index.ts` from `export * from '@testsaurus/shared'` to `export type * from '@testsaurus/shared'` for Next.js production build compatibility (value re-exports from external packages fail in Next.js prod).
- **D-11:** Add `shared` as a build dependency in `turbo.json` so the Turbo pipeline builds `@testsaurus/shared` before `backend` and `frontend`. This fixes CI reliability automatically.

### Claude's Discretion
- Exact TypeORM DataSource connection options in `data-source.ts` (follow existing pattern from `database.module.ts`)
- Whether to add `ThrottlerModule` in `AppModule` globally or only in the specific feature modules
- Error response format for 429 Too Many Requests (NestJS default is acceptable)
- Specific migration file naming

</decisions>

<specifics>
## Specific Ideas

- The `package.json` migration scripts already reference `src/database/data-source.ts` — the planner should create this file, not add new scripts.
- `synchronize: true` is currently hardcoded (not env-var driven) in `database.module.ts`. The fix should be `synchronize: config.get('NODE_ENV') !== 'production'` using the existing `ConfigService` pattern already in that file.
- The `ThrottlerGuard` must extract user identity from `request.user` (the Auth0 JWT user object), not from IP — this matches the existing auth pattern where all AI endpoints already require `@RequireScope()`.

</specifics>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Database & Migrations
- `backend/src/database/database.module.ts` — Current TypeORM config with `synchronize: true`; pattern for `ConfigService` injection to replicate in `data-source.ts`
- `backend/package.json` §scripts — Existing `migration:generate`, `migration:run`, `migration:revert` scripts that reference `data-source.ts`

### AI Endpoints (Rate Limiting)
- `backend/src/ai-generation/ai-generation.controller.ts` — Endpoints to throttle
- `backend/src/ai-chat/ai-chat.controller.ts` — Endpoints to throttle
- `backend/src/common/guards/jwt.strategy.ts` — Auth user object shape (needed for custom ThrottlerGuard user key extraction)

### Shared Package
- `shared/package.json` — Current state: missing `exports` field and `files` array
- `shared/src/index.ts` — Barrel export of all types
- `frontend/src/types/index.ts` — The re-export that currently breaks Next.js prod build
- `turbo.json` — Turbo pipeline config; needs `shared` dependency wiring

### Codebase Maps
- `.planning/codebase/CONCERNS.md` — Full list of known bugs and tech debt (authoritative)
- `.planning/codebase/STACK.md` — Stack versions and build tool details

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/src/database/database.module.ts`: ConfigService injection pattern — replicate exactly in `data-source.ts`
- `backend/src/common/guards/`: Auth guard patterns — model ThrottlerGuard user-key extractor similarly

### Established Patterns
- `ConfigService` from `@nestjs/config` is used for all env vars — follow same pattern in `data-source.ts`
- All AI endpoints already use `@RequireScope()` decorator — throttle guard should compose with this, not replace it
- Turbo pipeline orchestrates build order — adding `shared` as a dependency follows existing workspace pattern

### Integration Points
- `database.module.ts` → `data-source.ts`: both need the same TypeORM connection config
- `AppModule` or feature modules → `ThrottlerModule` registration
- `turbo.json` pipeline → `shared` build step added as dependency for `backend` and `frontend`

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 01-foundation-stability*
*Context gathered: 2026-04-10*
