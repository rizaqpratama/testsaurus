# Testsaurus

## What This Is

Testsaurus is an AI-enabled test case management platform for QA engineers. It provides the full lifecycle of test management — organizing test cases in folder hierarchies, executing test runs, tracking results — enhanced with an AI assistant that helps QA engineers write, review, and improve test cases using Gherkin syntax.

## Core Value

QA engineers can manage their entire test suite and get AI assistance without leaving the platform — writing better tests faster, with full traceability.

## Requirements

### Validated

<!-- Shipped and confirmed from existing codebase. -->

- ✓ User authentication via Auth0 JWT — existing
- ✓ Project CRUD with membership and scope-based RBAC — existing
- ✓ Folder tree management (nested, reorderable, with background) — existing
- ✓ Test case CRUD with Gherkin content, status, priority, metadata, tags — existing
- ✓ Test run execution with step-level tracking and artifacts — existing
- ✓ Semantic search via pgvector embeddings (Google Gemini) — existing
- ✓ AI chat assistant for QA workflow guidance — existing
- ✓ AI test case generation from Jira tickets / acceptance criteria — existing
- ✓ Jira Cloud + Data Center integration (fetch, comment, upload) — existing
- ✓ Confluence knowledge base ingestion — existing
- ✓ Generation profiles for AI configuration — existing
- ✓ Audit log for mutations — existing
- ✓ S3/MinIO file storage with presigned URLs — existing
- ✓ Embedded (cucumber-importable) scenario management — existing

### Active

<!-- Current milestone scope. -->

- [ ] Frontend production build is stable (no type export errors)
- [ ] Database migration system replaces synchronize:true
- [ ] Folder summarizer: LLM outlines behaviors/flows from direct-child test cases
- [ ] AI-powered test case gap suggestions per folder
- [ ] AI chat with project/folder context awareness and conversation threading
- [ ] Test run analytics: pass/fail rates, execution trends, coverage by folder/tag
- [ ] Full reporting dashboard with charts, export, and per-user stats
- [ ] Core backend test coverage (ProjectScopeGuard, critical services)
- [ ] Frontend test infrastructure with critical component tests
- [ ] Performance fixes: debounced search, folder cache invalidation, deprecated API replacements

### Out of Scope

- Mobile app — web-first, not planned this milestone
- Real-time collaboration — complex, deferred to future milestone
- External runner integration (Playwright/Cypress) — out of scope for this milestone
- OAuth providers beyond Auth0 — not needed, Auth0 handles federation
- Multi-tenant billing / SaaS pricing — not part of current roadmap

## Context

- **Monorepo:** Turbo with npm workspaces — backend (NestJS 11), frontend (Next.js 15/React 19), shared types package
- **AI stack:** Google Gemini (`gemini-embedding-001` for vectors, `gemini-3-flash-preview` for generation/chat), LangSmith for tracing
- **Known gaps to address:** `synchronize: true` is production footgun; frontend prod build broken on `@/types` export; 14/15 backend modules untested; zero frontend tests
- **AI features:** chat and generation already wired; this milestone extends intelligence to folder-level summarization and gap detection

## Constraints

- **Tech Stack**: NestJS + Next.js — no framework switches
- **AI Provider**: Google Gemini — existing SDK and LangSmith tracing should be preserved
- **Auth**: Auth0 — authentication layer is fixed
- **Database**: PostgreSQL with pgvector — no migrations to other databases

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Gemini for AI generation and embeddings | Already integrated with LangSmith tracing | ✓ Good |
| Auth0 for authentication | Handles federation, session management | ✓ Good |
| synchronize:true → replace with migrations | Production footgun, no rollback path | — Pending |
| Folder summarizer: direct children only | Prevents recursive deep summary complexity | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-04-10 after initialization*
