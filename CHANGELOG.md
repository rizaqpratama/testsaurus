# Changelog

## [24 May 2026] - Unreleased

### Cucumber Studio Integration Removed
- **Import retired** - removed the Cucumber Studio import page (`/projects/:projectId/cucumber-import`), its backend endpoints (`/api/v1/cucumber-import/*`, `/api/v1/projects/:projectId/cucumber-import*`), the personal Cucumber settings (`PATCH /api/v1/users/me/cucumber-settings`) and the `CUCUMBER_ACCESS_TOKEN` / `CUCUMBER_CLIENT_ID` / `CUCUMBER_UID` variables
- **Schema** - migration `RemoveCucumberStudio1793700000000` drops the `cucumber_migration_skips` tables (including the legacy and archive names) and the `users` Cucumber credential columns. Test cases imported earlier stay, with their metadata
- Gherkin editing and local `.feature` file import are unchanged

### AI Workflow Runtime Migration
- **Unified page generation runtime** - page generation flows now execute through `POST /api/v1/workflows/run` via workflow entrypoints:
  - `test_case_generation` with `entrypoint: page:ai_generate`
  - `jira_generation` with `entrypoint: page:jira_generation`
- **Legacy endpoint removal** - removed:
  - `POST /api/v1/projects/:projectId/ai/generate`
  - `POST /api/v1/projects/:projectId/ai/generate-from-jira`
- **Migration note** - clients should call `/api/v1/workflows/run` for page generation paths. Existing Jira ticket fetch and profile suggestion endpoints remain available.

## [30 Jul 2026] - 0.4.2

### Authentication
- **Recoverable callback errors** - a failed Auth0 callback (for example an Action rejecting accounts outside the approved company domains, which returns `/auth/callback?error=access_denied`) now redirects to `/auth/error` with an explanation and recovery actions instead of the SDK's default error response
- **Session reset route** - `/auth/reset` expires the session, chunked-session, transaction, and legacy `appSession` cookies and then hands off to `/auth/logout`, so the rejected account is signed out at Auth0 too and the next login shows a fresh form rather than looping back to the same error
- **Same-origin `returnTo`** - the post-login redirect now only accepts same-origin paths

## [7 Jul 2026] - 0.4.1

### Cucumber Import
- **Metadata key dedupe** - deduplicate duplicate Cucumber tag-derived metadata keys before test-case creation so repeated tag keys no longer fail import on the `test_case_metadata` unique constraint
- **Atomic test-case creation** - wrap test case insert, `refId` allocation, and metadata persistence in one transaction so metadata failures do not leave partially imported test cases behind without Cucumber import markers

## [11 Jun 2026] - 0.3.2

### Cucumber Import
- **Folder tree browse flow** - replaced the flat folder panel with a lazy-loading tree that expands on demand and loads scenarios per node
- **Nested destination folders** - added a new-folder destination mode that accepts slash-separated paths and creates nested folders in sequence
- **Destination routing fixes** - kept empty relative-path scenarios under the selected destination base and mirrored only relative sub-paths when new-folder mode is used

## [8 May 2026] - 0.3.1

### Test Cases & Data Model
- **Bulk delete support** - added multi-select deletion flow for test cases in the frontend tree/list experience
- **Test case reference search** - added `tcRef` query support and surfaced it through API/search tooling
- **Automation coverage field** - added dedicated automation test coverage support (entity/DTO/service + DB migration)

### Cucumber Import
- **Import flow enhancements** - updated project cucumber import page and backend import mapping behavior
- **Credential updates** - added migration for Cucumber access token column support

### Navigation & Project Settings
- **Sidebar IA regrouping** - reorganized project sidebar into functional groups: Workspace, Test Design, Execution, Knowledge & AI, Team & Access, and Administration
- **Workspace updates** - renamed `Dashboard` to `Overview`, added `Projects` quick-switch, and added `Dashboard (soon)` placeholder
- **Execution updates** - added `Expedio Runner (soon)` placeholder
- **Members separation** - moved project members management to `/projects/[projectId]/members`, removed it from Project Settings sidebar, and redirected legacy settings-members path
- **Icon refresh** - migrated key sidebar icons to `lucide-react` and consolidated imports

### MCP Server & Platform
- **MCP fixes** - shipped fixes and updates across MCP server tools (`projects`, `folders`, `knowledge`, `test-cases`, `test-runs`) and root wiring
- **Package alignment** - updated frontend/backend/mcp package metadata and lockfile alignment for released behavior

---

*Release scope from `dev` ahead of `master` (commits: `5b2f667` .. `52def10`); tag `0.3.1` points to `52def10`*

## [6 May 2026] - 0.3.0

### AI & LLM
- **LangGraph Migration** - migrated chat agent and generation pipeline to LangGraph orchestration layer, replacing legacy Gemini wrappers
- **Real-time streaming** - added real-time streaming responses for AI chat panel
- **Refine proposals** - added `refine_proposals` tool for iterative test case refinement
- **Gherkin validation** - validate Gherkin syntax before returning generation proposals
- **Folder context injection** - inject folder background into generation context for better proposals
- **Prompt versioning** - persist `promptVersion` on assistant messages; DB-backed prompt template storage with super-admin CRUD UI
- **LangGraph hardening** - hardened LangGraph chat flow with `graph.stream()` and `DB_*` env vars for PostgresSaver
- **AI improvements #5-#10** - search, validation, caching, fallback, summarization, versioning enhancements

### MCP Server
- **MCP server foundation** - added MCP server for AI agent access to Testsaurus
- **Test case tools** - added `create_test_case` and `update_test_case` tools
- **Auth** - support `x-api-key` auth with token fallback
- **Build** - stabilized build memory usage; excluded from turbo build/dev tasks
- **Docs** - added usage and setup README

### Authentication
- **API key auth** - added API key authentication for machine-to-machine access
- **Guards & tests** - added API key auth guards and service specs

### UI/UX
- **Design system** - applied Cursor-inspired design system with CSS design tokens and dark mode support
- **Token migration** - replaced hardcoded hex colors with CSS variables across all components
- **Pages migrated to tokens** - project settings, product knowledge, embedded-scenarios, generation-profiles, test run pages, settings, knowledge pages
- **Test cases layout** - moved folder tree to secondary sidebar on test-cases page
- **Search dialog** - added search filters with collapsible UI and dark mode polish
- **Typography normalization** - normalized app typography and color tokens across the UI
- **UI standardization** - standardized styling for settings forms, dialogs, and AI components
- **Sonner toasts** - added `sonner` for toast notifications

### Backend
- **TypeORM migrations** - added migration system with initial schema baseline and conditional `synchronize`
- **Project backups** - added backup and restore workflows with restore guardrails and lifecycle actions
- **Rate limiting** - installed `@nestjs/throttler` and applied `UserThrottlerGuard` to AI controllers
- **Cucumber** - allow users to override Cucumber Studio credentials
- **Scheduler** - added scheduler support

### Frontend
- **Profile page** - added profile page and project settings components
- **Accessibility** - added `data-testid` and `aria` attributes across frontend components
- **Type exports** - fixed shared package type re-export and frontend type barrel issues

### DevOps & Tooling
- **Shared package** - fixed shared package build with proper `exports` and `files` fields in `package.json`
- **TypeScript** - resolved tsconfig errors, fixed `ignoreDeprecations` for TypeScript 5.x
- **Tests** - repaired broken tests introduced by dev merge; added test suite with line numbers to test cases
- **Turbo** - excluded `mcp-server` from build/dev tasks
- **Docs** - updated README to reflect QA platform scope; updated `CLAUDE.md` and `AGENTS.md` with GSD planning system
- **Docker** - updated Dockerfile and `AppManualService` docs path

### Fixes
- Fixed dialog colors and auto-refresh folder view after save
- Fixed tag colors on test cases
- Fixed duplicate `prompt_versions`/`api_keys` in InitialSchema migration
- Fixed PromptBlock position and CucumberUser column migrations
- Fixed mock setup in project/role/test-case/users service specs
- Fixed AppManualService docs path alignment
- Fixed frontend tsconfig build info drift

---

*Generated from merge commit `446699b` (PR #33 dev -> master)*
