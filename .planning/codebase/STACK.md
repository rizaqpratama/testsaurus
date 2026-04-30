# Technology Stack

**Analysis Date:** 2026-04-09

## Languages

**Primary:**
- TypeScript 5.7 - All backend (NestJS) and frontend (Next.js) code
- SQL - PostgreSQL queries via TypeORM and raw DataSource queries

**Secondary:**
- JavaScript - Build tooling, config files
- Markdown/MDX - Documentation in `docs/`, rendered by `docs-site/`

## Runtime

**Environment:**
- Node.js 24+ (enforced via `engines.node >= 24.0.0` in root `package.json`)

**Package Manager:**
- npm 10.8.2 (specified via `packageManager` field in root `package.json`)
- Lockfile: `package-lock.json` present at repo root

## Monorepo

**Orchestrator:**
- Turbo 2.4.2 — task runner for `build`, `dev`, `test`
- Config: `turbo.json` at repo root
- Workspaces: `backend`, `frontend`, `shared`, `docs-site`

**Shared Package:**
- `@testsaurus/shared` (`shared/`) — TypeScript types and interfaces, compiled to `shared/dist/`
- Consumed as devDependency by backend and frontend, imported at build time

## Frameworks

**Backend (`backend/`):**
- NestJS 11.0 — Core framework, DI, modules, guards, interceptors, filters
- `@nestjs/typeorm` 11.0 — TypeORM integration
- `@nestjs/passport` 11.0 + `passport-jwt` — JWT auth via Passport strategy
- `@nestjs/swagger` 11.0 — OpenAPI docs at `/api/docs`
- `@nestjs/config` 4.0 — Environment config injection
- `@nestjs/cache-manager` 3.1 + `cache-manager` 6.3 — In-memory caching

**Frontend (`frontend/`):**
- Next.js 15.5 with App Router — SSR/SSG pages
- React 19.0 — Component library

**Docs (`docs-site/`):**
- Docusaurus 3.0 — Documentation site serving content from `docs/`

## Key Dependencies

**Backend Critical:**
- `typeorm` 0.3.20 — ORM with entity-based schema management (`synchronize: true` in dev)
- `pg` 8.20 — PostgreSQL driver
- `@aws-sdk/client-s3` 3.x + `@aws-sdk/s3-request-presigner` 3.x — S3-compatible object storage (MinIO in dev)
- `@google/genai` 1.46 — Google Gemini AI SDK for embeddings (`gemini-embedding-001`, 768 dimensions) and generation (`gemini-3-flash-preview`)
- `langsmith` 0.5 — LLM observability/tracing, wraps Gemini calls via `wrapGemini`
- `@cucumber/gherkin` 39.0 + `@cucumber/messages` 32.2 — Gherkin parsing for test case content
- `jwks-rsa` 4.0 — JWKS endpoint fetching for Auth0 JWT validation
- `pdf-parse` 1.1 — PDF text extraction for knowledge document ingestion
- `turndown` 7.2 + `turndown-plugin-gfm` — HTML-to-Markdown conversion (Confluence content)
- `uuid` 9.0 — UUID generation for storage keys

**Frontend Critical:**
- `@auth0/nextjs-auth0` 4.16 — Auth0 session management, token handling, middleware
- `zustand` 5.0 — Global state management (`src/store/index.ts`)
- `swr` 2.3 — Data fetching and caching
- `class-variance-authority` 0.7 + `clsx` 2.1 + `tailwind-merge` 3.5 — Component variant system (`cn()` utility)
- `lucide-react` 0.577 — Icon library
- `sonner` 2.0 — Toast notifications
- `react-markdown` 10.1 + `remark-gfm` — Markdown rendering
- `jszip` 3.10 — ZIP file handling
- `posthog-js` 1.364 — Product analytics (declared in dependencies, usage not found in src)
- `radix-ui` 1.4 + `@base-ui/react` 1.3 — Headless UI primitives
- `shadcn` 4.0 — Component scaffolding tooling
- `@codemirror/*` 6.x — Code editor for `GherkinEditor` component (SSR-disabled)

## Testing

**Backend:**
- Jest 29.7 with `ts-jest` 29.4 transformer
- `@nestjs/testing` 11.0 — NestJS test utilities
- `supertest` 7.2 — HTTP integration testing
- Test pattern: `*.spec.ts` files in `src/`, plus `backend/test/` for e2e
- Coverage output: `backend/coverage/`

**Frontend:**
- No test framework configured — `npm run test` prints "No tests yet" and exits 0

## Build/Dev Tools

**Backend:**
- `@nestjs/cli` 11.0 — `nest build` / `nest start --watch`
- TypeScript target: `ES2021`, `commonjs` module, `outDir: ./dist`
- Decorators: `emitDecoratorMetadata: true`, `experimentalDecorators: true`
- Strict mode: OFF (`strictNullChecks: false`, `noImplicitAny: false`)
- Migrations: `typeorm-ts-node-commonjs` CLI, scripts in `backend/src/database/migrations/`
- Data source config: `backend/src/database/data-source.ts`

**Frontend:**
- Next.js built-in compiler
- TypeScript target: `ES2017`, strict mode: ON
- Path alias: `@/*` → `./src/*`
- PostCSS with `postcss-import`
- Tailwind CSS 3.4 with `tw-animate-css`
- ESLint 9 with `eslint-config-next`
- shadcn config: `frontend/components.json` (style: `radix-nova`, baseColor: `neutral`)

## Configuration

**Environment (Backend):**
- `.env` file at `backend/` — loaded by `@nestjs/config`
- Template: `backend/.env.example`
- Key vars: `NODE_ENV`, `PORT`, `FRONTEND_URL`, `DB_*`, `S3_*`, `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `GOOGLE_API_KEY`, `JIRA_*`, `CONFLUENCE_BASE_URL`, `LANGSMITH_*`, `CUCUMBER_*`

**Environment (Frontend):**
- `.env.local` at `frontend/`
- Key vars: `NEXT_PUBLIC_API_URL`, `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`, `APP_BASE_URL`

**Build Config Files:**
- `backend/nest-cli.json` — NestJS CLI config
- `backend/tsconfig.json` — Backend TypeScript config
- `frontend/tsconfig.json` — Frontend TypeScript config
- `frontend/components.json` — shadcn config
- `turbo.json` — Turbo pipeline config

## Platform Requirements

**Development:**
- Node.js 24+, npm 10+
- PostgreSQL with `pgvector` extension (via Docker: `pgvector/pgvector:0.8.2-pg18-trixie`)
- S3-compatible object storage (MinIO recommended locally)
- Auth0 tenant

**Production (Docker):**
- `docker-compose.yml` runs: `postgres`, `backend`, `frontend`, `docs-site`
- PostgreSQL exposed on host port `5433`
- Requires external Docker network `minio_minionetwork` for MinIO access
- `NEXT_PUBLIC_API_URL` baked into frontend at Docker build time

---

*Stack analysis: 2026-04-09*
