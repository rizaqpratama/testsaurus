# Testsaurus — Agent Guide

> **Canonical project guide for all AI agents.** Covers stack, commands, auth, design system, and architecture. For Claude Code deep-dive specifics (entity schemas, DTOs, module scaffolding patterns, Zustand internals), see `CLAUDE.md`.

Testsaurus is a workspace-based QA platform for Gherkin test case management, manual execution, AI-assisted generation, product knowledge retrieval, and project-scoped AI chat.

## Snapshot

- Backend: NestJS 11
- Frontend: Next.js 15 App Router
- Runtime: Node.js 24+
- Monorepo: npm workspaces + Turbo
- Database: PostgreSQL + pgvector
- Shared package: `shared/`
- Docs site: `docs-site/`

## Commands

```bash
npm run dev
npm run build
npm run test

npm run dev:backend
npm run dev:frontend
npm run dev:docs

# TypeScript type checking
npm run typecheck        # runs tsc --noEmit in each workspace
# or run directly:
npx tsc --noEmit         # frontend
npx tsc --noEmit         # backend
```

## Current Repo State

- Root scripts are Turbo-based, not `concurrently`-based.
- Backend runtime is NestJS 11, not NestJS 10.
- Frontend auth uses Auth0 sessions and backend auth validates Auth0 bearer JWTs.
- `shared/` exists as a workspace package for common types.
- The repo currently has known build/test gaps around shared package resolution, frontend type exports, and frontend test/lint coverage.

## Backend

### Global behavior

- API prefix: `/api/v1`
- Swagger: `/api/docs`
- Response envelope: `{ data, meta }`
- Global `ValidationPipe`
- Global `TransformInterceptor`
- Global `HttpExceptionFilter`
- CORS origin from `FRONTEND_URL`

### Authentication

Current implementation:

- Frontend authenticates the browser with Auth0
- Frontend obtains an Auth0 access token in `frontend/src/app/layout.tsx`
- `UserProvider` stores the bearer token for frontend API requests and syncs user data through `POST /users/sync`
- Frontend API calls send `Authorization: Bearer <token>`
- Backend `AuthGuard` validates the JWT using Auth0 JWKS, stores the JWT payload on the request, and loads the local user via `UsersService.findByAuth0Sub(payload.sub)`
- `@AllowNewUser()` is used for first-time sync so a user can be created before normal guarded access

### Major backend modules

- `projects`
- `folders`
- `test-cases`
- `test-runs`
- `users`
- `roles`
- `tags`
- `generation-profiles`
- `product-knowledge`
- `embedding`
- `ai-generation`
- `ai-chat`
- `cucumber-import`
- `jira`
- `audit-log`
- `storage`

## Frontend

### Major app areas

- `/projects`
- `/projects/[projectId]`
- `/projects/[projectId]/test-cases`
- `/projects/[projectId]/folders/[folderId]`
- `/projects/[projectId]/test-runs`
- `/projects/[projectId]/embedded-scenarios`
- `/projects/[projectId]/generation-profiles`
- `/projects/[projectId]/knowledge`
- `/projects/[projectId]/members`
- `/admin/users`
- `/admin/roles`
- `/settings`

### Design System Reference

**All UI work MUST reference `DESIGN.md` at repo root.** This file defines the canonical color tokens, typography scale, spacing system, radius scale, and component specs. Before implementing any frontend feature, read `DESIGN.md` and use the project's CSS custom properties (defined in `frontend/src/app/globals.css`).

Key guidelines:
- **No raw Tailwind colors** (`gray-*`, `red-*`, `indigo-*`, `purple-*`, `orange-*`, `brand-*`). Use `var(--*)` tokens.
- **No `font-bold`** (700). Maximum weight is `font-semibold` (600).
- **No `dark:` prefixes**. CSS variables auto-invert in dark mode.
- **Page width**: `max-w-6xl` for all pages.
- **Error states**: `bg-[var(--destructive)]/10 text-[var(--destructive)]`.

### Frontend architecture notes

- App shell is built in `frontend/src/app/layout.tsx`
- `UserProvider` performs backend user sync
- `UserGate` waits for `userReady`
- Zustand store includes tabs and split-view state in addition to project/modal state
- `GherkinEditor` is client-only
- `useSearchParams` consumers still need `Suspense`
- `/docs` is rewritten through the frontend to `docs-site`

## Infrastructure

Current `docker-compose.yml` includes:

- `postgres`
- `backend`
- `frontend`
- `docs-site`

Current compose-specific facts:

- PostgreSQL host port is `5433`
- PostgreSQL image is `pgvector/pgvector:0.8.2-pg18-trixie`
- compose expects external network `minio_minionetwork`
- frontend image build bakes `NEXT_PUBLIC_API_URL`

### LLM model cards (system + BYOK)

- **System models**: API keys live in server environment variables, not in the database. Each system `LlmModelCard` row selects provider + model id; the backend maps provider to the matching env keys.
- **Personal BYOK**: user-supplied keys are stored encrypted (AES-256-GCM). Set `LLM_CREDENTIALS_ENCRYPTION_KEY` (32-byte value; base64 or 64-char hex) before creating personal cards.

Typical environment variables:

- `GOOGLE_API_KEY` — Gemini (`provider: gemini`) and bootstrap fallback when no platform default card is set
- `OPENAI_API_KEY` — OpenAI (`openai`)
- `ANTHROPIC_API_KEY` — Anthropic (`anthropic`)
- `MINIMAX_API_KEY`, `MINIMAX_GROUP_ID` — MiniMax (`minimax`) for system cards
- `ZHIPUAI_API_KEY` — Zhipu official GLM (`glm` with zhipu mode or no `baseUrl` on the card)
- `GLM_OPENAI_COMPAT_API_KEY` (or `OPENAI_API_KEY`) — GLM OpenAI-compatible endpoints when the card sets `baseUrl`
- `OLLAMA_BASE_URL` — default Ollama base when a card omits `baseUrl` (`ollama`)

---

## Planning & GSD System

The project uses a structured "Get Shit Done" (GSD) planning system for milestone execution.

### Planning Directory Structure

```
.planning/
  PROJECT.md          # Project definition, core value, constraints
  ROADMAP.md          # 7-phase roadmap for v1.0 milestone
  STATE.md           # Current project position and session continuity
  REQUIREMENTS.md    # All requirements (validated, active, out-of-scope)
  codebase/         # Codebase maps (concerns, stack, patterns)
  config.json       # Planning system configuration
  phases/           # Phase-by-phase plans (type: execute | defer)
    01-foundation-stability/
      01-CONTEXT.md    # Phase context: decisions, specifics, integration points
      01-01-PLAN.md    # Sub-plan 1 (execute)
      01-02-PLAN.md    # Sub-plan 2 (execute)
      ...
```

### GSD Workflow

1. Each phase has a `*-CONTEXT.md` with implementation decisions and canonical refs
2. Sub-plans (`*-0N-PLAN.md`) are authored before execution begins
3. Plans are executed in wave order within each phase
4. After completing a phase, update ROADMAP.md progress table and STATE.md

### Current Phase

- **Phase 1: Foundation Stability** — 4 plans (01-01 through 01-04), all ready, not yet executed
- Wave 1: `01-01` (frontend type export fix — no dependencies)
- Wave 2: `01-02`, `01-03`, `01-04` (DB migrations, shared packaging, rate limiting — no dependencies, can run in parallel)

### always-plan-first Workflow

`.agents/workflows/always-plan-first.md` is active — for every code change, no matter how small:
1. Research affected files
2. Write an `implementation_plan.md` artifact
3. Set `RequestFeedback = true` and **wait for approval** before writing code
4. After approval, implement and track in `task.md`

---

## Graphify Knowledge Graph

Graphify is installed in this project. Run it to build a navigable knowledge graph from any folder.

### Graphify Commands

```bash
/graphify                          # full pipeline on current directory
/graphify <path>                   # full pipeline on specific path
/graphify <path> --mode deep       # thorough extraction, richer INFERRED edges
/graphify <path> --update          # incremental - re-extract only new/changed files
/graphify <path> --cluster-only    # rerun clustering on existing graph
/graphify <path> --no-viz          # skip visualization, just report + JSON
/graphify query "<question>"       # BFS traversal - broad context
/graphify query "<question>" --dfs # DFS - trace a specific path
/graphify path "AuthModule" "Database"  # shortest path between two concepts
/graphify explain "SwinTransformer"      # plain-language explanation of a node
```

### Windows Environment Notes

**Python interpreter**: On Windows, `python3` is not in PATH by default. Use the miniconda3 interpreter directly:

```
C:\ProgramData\miniconda3\python.exe
```

When running graphify scripts that use `$(cat graphify-out/.graphify_python)` — on Windows, write the script to a temp file and execute it directly instead:

1. Write the Python script to `C:\Users\Rizaq\AppData\Local\Temp\graphify_query.py`
2. Run: `& "C:\ProgramData\miniconda3\python.exe" "C:\Users\Rizaq\AppData\Local\Temp\graphify_query.py"`

**PowerShell syntax**: Graphify's bash-style inline commands (e.g., `$(cat file)`) do not work in Windows PowerShell. Always write multi-line scripts to a `.py` file and execute via `& "C:\ProgramData\miniconda3\python.exe" <script>`.

**graphify-out location**: The output directory is at the project root: `C:\Users\Rizaq\works\qa\tools\testsaurus\graphify-out\`

### Graph Outputs

After a graphify run, outputs are in `graphify-out/`:

- `graph.html` — interactive graph (open in browser)
- `GRAPH_REPORT.md` — audit report with God Nodes, Surprising Connections, Suggested Questions
- `graph.json` — raw graph data for programmatic access

(End of file - total 182 lines)
