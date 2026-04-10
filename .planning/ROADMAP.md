# Roadmap: Testsaurus v1.0

**Milestone:** v1.0 — Polish + Features
**Goal:** Stabilize the foundation, add folder-level AI intelligence, improve chat, and build out full analytics/reporting.

---

## Phase 1: Foundation Stability

**Goal:** Fix the critical production blockers and infrastructure gaps so the codebase is safe to build on.

**Depends on:** —

**Requirements:** FOUND-01, FOUND-02, FOUND-03, FOUND-04

**Plans:** 4 plans

Plans:
- [ ] 01-01-PLAN.md — Fix frontend production build type export issue (`@/types`)
- [ ] 01-02-PLAN.md — Replace TypeORM `synchronize:true` with database migrations
- [ ] 01-03-PLAN.md — Fix `@testsaurus/shared` packaging for reliable backend build/test
- [ ] 01-04-PLAN.md — Add rate limiting to AI generation and chat endpoints

**Success Criteria:**
- `npm run build` succeeds for all workspaces without errors
- Migrations directory exists and schema changes are tracked
- Backend tests run cleanly with shared package
- AI endpoints return 429 after threshold exceeded

---

## Phase 2: Folder Intelligence

**Goal:** Give QA engineers AI-powered insight into what each folder tests and what's missing.

**Depends on:** Phase 1

**Requirements:** FOLD-01, FOLD-02, FOLD-03, FOLD-04

**Plans:**
- 02-01: Backend — folder summary endpoint (LLM summarizes direct-child test cases)
- 02-02: Backend — test case gap suggestion endpoint per folder
- 02-03: Frontend — folder detail UI with summary panel and suggestion display

**Success Criteria:**
- Folder detail page shows a generated summary describing tested behaviors/flows
- Summary is generated only from direct children (not recursive)
- User can refresh the summary
- Suggested missing test areas displayed alongside existing cases

---

## Phase 3: AI Chat Enhancement

**Goal:** Make the AI chat assistant contextually aware of the active project/folder and capable of creating test cases directly.

**Depends on:** Phase 1

**Requirements:** CHAT-01, CHAT-02, CHAT-03

**Plans:**
- 03-01: Backend — scope chat sessions to project and optional folder context
- 03-02: Backend — persist conversation threading across messages within a session
- 03-03: Frontend — chat UI shows context scope; supports inline test case creation from response

**Success Criteria:**
- Chat responses reference test cases and folders from the active project
- Conversation history preserved within a session
- User can create a test case from chat response in one click

---

## Phase 4: Test Run Analytics

**Goal:** Surface actionable metrics from test run results — pass rates, trends, and coverage breakdowns.

**Depends on:** Phase 1

**Requirements:** ANLT-01, ANLT-02, ANLT-03

**Plans:**
- 04-01: Backend — analytics endpoints (run stats, trend aggregation, coverage by folder/tag)
- 04-02: Frontend — test run detail analytics panel (pass/fail breakdown, percentages)
- 04-03: Frontend — project dashboard execution trends chart

**Success Criteria:**
- Test run detail shows pass/fail/blocked percentages
- Dashboard shows execution trend across last N test runs
- Coverage breakdown filterable by folder and tag

---

## Phase 5: Reporting Dashboard

**Goal:** Build a full reporting view with charts, CSV export, per-user stats, and execution history.

**Depends on:** Phase 4

**Requirements:** RPRT-01, RPRT-02, RPRT-03, RPRT-04

**Plans:**
- 05-01: Backend — reporting endpoints (per-user stats, execution history, export data)
- 05-02: Frontend — dedicated reports page with charts and filters
- 05-03: Frontend — CSV export and execution history timeline

**Success Criteria:**
- Reports page shows charts for pass rate, activity, coverage
- CSV export downloadable for any date range
- Per-user stats table shows each member's execution activity
- Execution history timeline visible on dashboard

---

## Phase 6: Test Coverage

**Goal:** Establish test infrastructure for both backend and frontend to prevent regressions.

**Depends on:** Phase 1

**Requirements:** TEST-01, TEST-02, TEST-03

**Plans:**
- 06-01: Backend — unit tests for ProjectScopeGuard and 5 core service modules
- 06-02: Frontend — configure test infrastructure (Vitest + Testing Library); write tests for critical components

**Success Criteria:**
- `npm run test` runs real tests (not placeholder) across backend and frontend
- ProjectScopeGuard has coverage for happy path and 403 scenarios
- At least 5 backend service modules have passing unit tests
- At least 3 frontend components (TestCaseList, TestRunDetail, FolderDetail) have tests

---

## Phase 7: Performance & UX Polish

**Goal:** Fix known performance bottlenecks and UX rough edges identified in the codebase map.

**Depends on:** Phase 1

**Requirements:** PERF-01, PERF-02, PERF-03, PERF-04

**Plans:**
- 07-01: Backend — replace deprecated findByIds() calls; fix folder tree cache invalidation on moves
- 07-02: Frontend — debounce TestRunDetail search; replace alert() with sonner toasts

**Success Criteria:**
- No more findByIds() calls in codebase
- Folder tree reflects correct state after moving a folder
- TestRunDetail search triggers on 300ms debounce, not every keystroke
- Error feedback uses toast notifications, not browser alert()

---

## Progress

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 — Foundation Stability | Not started | 4 | 0/4 |
| 2 — Folder Intelligence | Not started | 3 | 0/3 |
| 3 — AI Chat Enhancement | Not started | 3 | 0/3 |
| 4 — Test Run Analytics | Not started | 3 | 0/3 |
| 5 — Reporting Dashboard | Not started | 3 | 0/3 |
| 6 — Test Coverage | Not started | 2 | 0/2 |
| 7 — Performance & UX Polish | Not started | 2 | 0/2 |

**Total:** 7 phases, 20 plans

---
*Roadmap created: 2026-04-10*
*Milestone: v1.0*
