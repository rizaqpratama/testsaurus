# Requirements: Testsaurus

**Defined:** 2026-04-10
**Core Value:** QA engineers can manage their entire test suite and get AI assistance without leaving the platform — writing better tests faster, with full traceability.

## v1 Requirements

### Foundation Stability

- [ ] **FOUND-01**: Frontend production build succeeds without type export errors
- [ ] **FOUND-02**: Database migration system replaces synchronize:true for safe schema evolution
- [ ] **FOUND-03**: @testsaurus/shared packaging builds and tests reliably in backend
- [ ] **FOUND-04**: AI endpoints (generation, chat) have rate limiting to prevent abuse

### Folder Intelligence

- [ ] **FOLD-01**: User can generate an LLM summary of a folder's test coverage from its direct-child test cases
- [ ] **FOLD-02**: Summary describes the behaviors and flows tested, not just test case titles
- [ ] **FOLD-03**: User can trigger a refresh of the folder summary after test cases change
- [ ] **FOLD-04**: AI surfaces suggested missing test case areas based on existing test cases in a folder

### AI Chat Enhancement

- [ ] **CHAT-01**: Chat context is scoped to the active project and optionally the active folder
- [ ] **CHAT-02**: Chat maintains conversation threading so history is preserved across messages
- [ ] **CHAT-03**: Chat can create test cases directly from conversation output

### Test Run Analytics

- [ ] **ANLT-01**: Test run detail shows pass/fail/blocked rate breakdown with percentages
- [ ] **ANLT-02**: Project dashboard shows execution trends across recent test runs
- [ ] **ANLT-03**: Coverage breakdown available by folder and by tag

### Reporting Dashboard

- [ ] **RPRT-01**: Dashboard displays charts for key test metrics (pass rate, coverage, activity)
- [ ] **RPRT-02**: Reports are exportable as CSV
- [ ] **RPRT-03**: Per-user execution statistics (tests run, pass rate) are visible
- [ ] **RPRT-04**: Execution history timeline shows activity over time

### Test Coverage

- [ ] **TEST-01**: ProjectScopeGuard has unit test coverage
- [ ] **TEST-02**: At least 5 core backend service modules have unit tests
- [ ] **TEST-03**: Frontend has test infrastructure (Jest/Vitest + Testing Library) with tests for critical components

### Performance & UX

- [ ] **PERF-01**: TestRunDetail case selector search is debounced (no per-keystroke re-fetch)
- [ ] **PERF-02**: Folder tree cache invalidates correctly when a folder is moved
- [ ] **PERF-03**: Deprecated TypeORM findByIds() calls replaced with findBy({ id: In([...]) })
- [ ] **PERF-04**: TestRunDetail errors use toast notifications instead of browser alert()

## v2 Requirements

### Advanced AI

- **AI-V2-01**: AI chat has long-term memory across sessions
- **AI-V2-02**: AI can analyze test run results and suggest test improvements
- **AI-V2-03**: Bulk AI generation from multiple Jira tickets in one flow

### Integrations

- **INT-V2-01**: GitHub/GitLab integration for linking test cases to PRs
- **INT-V2-02**: Slack notifications for test run completions
- **INT-V2-03**: Webhook support for CI/CD pipeline triggers

### Collaboration

- **COLLAB-V2-01**: Real-time presence (who's viewing/editing)
- **COLLAB-V2-02**: Test case review/approval workflow
- **COLLAB-V2-03**: Comments on test cases

## Out of Scope

| Feature | Reason |
|---------|--------|
| Mobile app | Web-first; mobile deferred |
| Real-time collaboration | High complexity, not core value |
| External runner integration (Playwright, Cypress) | Different domain, future milestone |
| OAuth providers beyond Auth0 | Auth0 handles federation already |
| Multi-tenant billing | Not part of this product's goals currently |
| Video/screenshot comparison | Out of scope for this milestone |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-01 | Phase 1 | Pending |
| FOUND-02 | Phase 1 | Pending |
| FOUND-03 | Phase 1 | Pending |
| FOUND-04 | Phase 1 | Pending |
| FOLD-01 | Phase 2 | Pending |
| FOLD-02 | Phase 2 | Pending |
| FOLD-03 | Phase 2 | Pending |
| FOLD-04 | Phase 2 | Pending |
| CHAT-01 | Phase 3 | Pending |
| CHAT-02 | Phase 3 | Pending |
| CHAT-03 | Phase 3 | Pending |
| ANLT-01 | Phase 4 | Pending |
| ANLT-02 | Phase 4 | Pending |
| ANLT-03 | Phase 4 | Pending |
| RPRT-01 | Phase 5 | Pending |
| RPRT-02 | Phase 5 | Pending |
| RPRT-03 | Phase 5 | Pending |
| RPRT-04 | Phase 5 | Pending |
| TEST-01 | Phase 6 | Pending |
| TEST-02 | Phase 6 | Pending |
| TEST-03 | Phase 6 | Pending |
| PERF-01 | Phase 7 | Pending |
| PERF-02 | Phase 7 | Pending |
| PERF-03 | Phase 7 | Pending |
| PERF-04 | Phase 7 | Pending |

**Coverage:**
- v1 requirements: 25 total
- Mapped to phases: 25
- Unmapped: 0 ✓

---
*Requirements defined: 2026-04-10*
*Last updated: 2026-04-10 after initial definition*
