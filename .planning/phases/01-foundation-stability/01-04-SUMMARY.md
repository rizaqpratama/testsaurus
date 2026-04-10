---
phase: 01-foundation-stability
plan: "04"
subsystem: api
tags: [nestjs, throttler, rate-limiting, auth0, jwt]

# Dependency graph
requires:
  - phase: 01-foundation-stability
    provides: JWT auth guard and request.user.sub from JwtStrategy
provides:
  - Per-user rate limiting (20 req/60 sec) on all AI generation and AI chat endpoints
  - UserThrottlerGuard keyed on Auth0 user sub
affects:
  - ai-generation
  - ai-chat

# Tech tracking
tech-stack:
  added:
    - "@nestjs/throttler ^6.5.0"
  patterns:
    - "Feature-scoped ThrottlerModule.forRoot in individual AI modules (not global APP_GUARD)"
    - "UserThrottlerGuard overrides getTracker() to key on req.user?.sub instead of IP"
    - "Class-level @UseGuards + @Throttle decorators on AI controllers"

key-files:
  created:
    - backend/src/common/guards/user-throttler.guard.ts
  modified:
    - backend/package.json
    - backend/src/ai-generation/ai-generation.module.ts
    - backend/src/ai-generation/ai-generation.controller.ts
    - backend/src/ai-chat/ai-chat.module.ts
    - backend/src/ai-chat/ai-chat.controller.ts

key-decisions:
  - "ThrottlerModule registered per-feature (not globally) to avoid rate-limiting non-AI endpoints"
  - "Rate limit key is Auth0 user sub from JWT — not client IP — to bound cost per identity"
  - "Fallback to req.ip in getTracker() as safety net only; all AI routes require JwtAuthGuard"
  - "20 requests per 60-second window (ttl: 60000ms) per D-06 decision"

patterns-established:
  - "Per-feature ThrottlerModule.forRoot: add to individual feature modules, not app.module.ts"
  - "UserThrottlerGuard: extend ThrottlerGuard, override getTracker() for identity-based keying"

requirements-completed:
  - FOUND-04

# Metrics
duration: 15min
completed: 2026-04-10
---

# Phase 1 Plan 04: AI Endpoint Rate Limiting Summary

**Per-user rate limiting (20 req/60 sec) added to AI generation and AI chat via @nestjs/throttler with UserThrottlerGuard keyed on Auth0 user sub**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-04-10T00:00:00Z
- **Completed:** 2026-04-10T00:15:00Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Installed `@nestjs/throttler ^6.5.0` in backend dependencies
- Created `UserThrottlerGuard` extending `ThrottlerGuard` with `getTracker()` override keyed on `req.user?.sub`
- Registered `ThrottlerModule.forRoot([{ttl: 60000, limit: 20}])` in `AiGenerationModule` and `AiChatModule`
- Applied `@UseGuards(UserThrottlerGuard)` and `@Throttle({ default: { ttl: 60000, limit: 20 } })` at class level on both AI controllers
- Backend TypeScript build passes with zero errors

## Task Commits

Each task was committed atomically:

1. **Task 1: Install @nestjs/throttler and create UserThrottlerGuard** - `4aeb8d1` (feat)
2. **Task 2: Register ThrottlerModule and apply guard to AI controllers** - `2a3ad42` (feat)

**Plan metadata:** (docs commit — see final commit after this summary)

## Files Created/Modified

- `backend/src/common/guards/user-throttler.guard.ts` — UserThrottlerGuard extending ThrottlerGuard; getTracker() returns req.user?.sub ?? req.ip
- `backend/package.json` — @nestjs/throttler ^6.5.0 added to dependencies
- `backend/src/ai-generation/ai-generation.module.ts` — ThrottlerModule.forRoot registered in imports
- `backend/src/ai-generation/ai-generation.controller.ts` — @UseGuards(UserThrottlerGuard) and @Throttle at class level
- `backend/src/ai-chat/ai-chat.module.ts` — ThrottlerModule.forRoot registered in imports
- `backend/src/ai-chat/ai-chat.controller.ts` — @UseGuards(UserThrottlerGuard) and @Throttle at class level

## Decisions Made

- Used feature-scoped `ThrottlerModule.forRoot` (not a global `APP_GUARD`) so non-AI endpoints are unaffected
- Rate limit key is Auth0 user `sub` (not IP) to prevent per-identity cost abuse rather than per-IP
- 20 req/60 sec window per D-06 decision from phase context
- `UserThrottlerGuard` lives in `common/guards/` alongside `AuthGuard` and `ProjectScopeGuard` but is NOT registered in `GuardsModule`

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- AI endpoint rate limiting is fully operational; HTTP 429 will be returned after the 21st request within 60 seconds per authenticated user
- Non-AI endpoints remain unthrottled as intended
- Phase 2 (Folder Intelligence) can proceed — no blockers from this plan

## Self-Check: PASSED

- FOUND: .planning/phases/01-foundation-stability/01-04-SUMMARY.md
- FOUND: backend/src/common/guards/user-throttler.guard.ts
- FOUND: commit 4aeb8d1 (Task 1)
- FOUND: commit 2a3ad42 (Task 2)

---
*Phase: 01-foundation-stability*
*Completed: 2026-04-10*
