# External Integrations

**Analysis Date:** 2026-04-09

## APIs & External Services

**AI / Machine Learning:**
- Google Gemini (via `@google/genai` 1.46)
  - SDK/Client: `GoogleGenAI` from `@google/genai`; wrapped with `wrapGemini` from `langsmith/wrappers/gemini` for tracing
  - Auth: `GOOGLE_API_KEY` env var
  - Used for:
    - Semantic embeddings: model `gemini-embedding-001` (768 dimensions) in `backend/src/embedding/embedding.service.ts`
    - Test case generation: model `gemini-3-flash-preview` in `backend/src/ai-generation/ai-generation.service.ts`
    - AI chat assistant: model configured in `backend/src/ai-chat/ai-chat.service.ts`
  - Feature gating: all AI features disabled gracefully when `GOOGLE_API_KEY` is absent

- LangSmith (via `langsmith` 0.5)
  - Purpose: LLM call tracing and observability
  - Auth: `LANGSMITH_API_KEY` env var
  - Config: `LANGSMITH_TRACING`, `LANGSMITH_ENDPOINT`, `LANGSMITH_PROJECT`
  - Integration: wraps Gemini client calls via `wrapGemini()` in AI generation and chat services

**Project Management:**
- Jira Cloud + Jira Data Center (native `fetch()`)
  - Implementation: `backend/src/jira/jira.service.ts`
  - Auth: `JIRA_USER_EMAIL` + `JIRA_API_TOKEN` (Basic auth, base64-encoded)
  - Config: `JIRA_BASE_URL`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`
  - API version detection: Atlassian Cloud (`.atlassian.net`) → REST API v3; Data Center → REST API v2
  - Capabilities: fetch tickets with acceptance criteria, post comments, upload attachments
  - Per-user credentials: supported — callers can pass `{ token, baseUrl, userEmail }` to override env defaults
  - Feature gating: disabled gracefully when env vars absent

- Confluence (native `fetch()`)
  - Implementation: `backend/src/product-knowledge/product-knowledge.service.ts`
  - Auth: shared with Jira — uses `JIRA_USER_EMAIL` + `JIRA_API_TOKEN`
  - Config: `CONFLUENCE_BASE_URL` (falls back to `JIRA_BASE_URL` if unset)
  - Capabilities: fetch pages/spaces, parse HTML content via `ConfluenceHtmlParser`, chunk and embed for knowledge base
  - HTML parsing: `backend/src/product-knowledge/confluence-html-parser.ts`

- Cucumber Studio (native `fetch()`, temporary)
  - Implementation: `backend/src/cucumber-import/cucumber-import.service.ts`
  - Auth: `CUCUMBER_ACCESS_TOKEN`, `CUCUMBER_CLIENT_ID`, `CUCUMBER_UID`
  - Purpose: One-time migration import from Cucumber Studio — marked as temporary, to be removed post-migration

## Data Storage

**Databases:**
- PostgreSQL 18 with pgvector extension
  - Docker image: `pgvector/pgvector:0.8.2-pg18-trixie`
  - Connection: `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`
  - Client/ORM: TypeORM 0.3 via `@nestjs/typeorm` — entity classes in each module's `*.entity.ts`
  - Schema management: `synchronize: true` in development (auto-DDL); migrations in `backend/src/database/migrations/`
  - Entities registered: `backend/src/database/database.module.ts`
  - Vector storage: raw SQL table `test_case_embeddings` with `vector(768)` column, created by `EmbeddingService.onModuleInit()`, indexed with `pgvector` ANN index
  - Query logging: enabled in non-production via `backend/src/database/query.logger.ts`

**File Storage:**
- S3-compatible object storage (MinIO in development, any S3-compatible service in production)
  - SDK: `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`
  - Implementation: `backend/src/storage/storage.service.ts`
  - Config: `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION`
  - Access pattern: `forcePathStyle: true` (required for MinIO)
  - Capabilities: upload, delete, stream download, generate presigned URLs
  - Docker network: requires `minio_minionetwork` external Docker network for backend container access
  - Used by: test run artifacts, knowledge document PDFs

**Caching:**
- In-memory cache via `cache-manager` 6.3 + `@nestjs/cache-manager` 3.1
- No external Redis — cache is process-local
- Used in: `EmbeddingService` (embedding cache), `CucumberImportService`

## Authentication & Identity

**Auth Provider: Auth0**

- Backend (JWT validation):
  - Implementation: `backend/src/common/guards/jwt.strategy.ts` + `backend/src/common/guards/auth.guard.ts`
  - Library: `passport-jwt` + `jwks-rsa`
  - Flow: RS256 JWT → `jwks-rsa` fetches JWKS from `https://{AUTH0_DOMAIN}/.well-known/jwks.json` → validates signature, audience, issuer
  - Config: `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`
  - JWKS caching: enabled with rate limiting (5 req/min)
  - Global guard applied; bypass with `@SkipAuth()` or `@AllowNewUser()` decorators

- Frontend (session management):
  - Library: `@auth0/nextjs-auth0` 4.16
  - Implementation: `frontend/src/lib/auth0.ts`, session reading in `frontend/src/app/layout.tsx`
  - Flow: Auth0 session → `auth0.getAccessToken()` → JWT injected into API requests via `setAccessToken()` in `frontend/src/lib/api/client.ts`
  - Config: `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`
  - Stale session handling: redirect to `/auth/logout` on token acquisition failure
  - Routes: `/auth/login`, `/auth/logout`, `/auth/callback` (handled by `@auth0/nextjs-auth0`)

- User sync:
  - `UserProvider` component syncs Auth0 user to backend on first login via `@AllowNewUser()` endpoint
  - `UserGate` blocks UI rendering until sync completes

## Monitoring & Observability

**LLM Tracing:**
- LangSmith — traces all Gemini AI calls
- Config via `LANGSMITH_*` env vars

**Error Tracking:**
- None configured (no Sentry, Datadog, etc.)

**Logs:**
- Backend: NestJS built-in `Logger` class used throughout all services
- Database: `QueryLogger` in `backend/src/database/query.logger.ts` — active in non-production environments
- Frontend: console-based only

**Analytics:**
- PostHog (`posthog-js` 1.364) declared as a dependency in `frontend/package.json` but no usage found in `frontend/src/`

## CI/CD & Deployment

**Hosting:**
- Docker Compose (`docker-compose.yml`) — production deployment
- Services: `postgres`, `backend`, `frontend`, `docs-site`
- No cloud-provider-specific config detected (Vercel, AWS, GCP, etc.)

**CI Pipeline:**
- None detected (no GitHub Actions, CircleCI, etc. config files found)

## Environment Configuration

**Required env vars (backend):**
- `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` — PostgreSQL connection
- `AUTH0_DOMAIN`, `AUTH0_AUDIENCE` — JWT validation
- `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_REGION` — file storage

**Optional env vars (backend, feature-gated):**
- `GOOGLE_API_KEY` — enables AI embedding, generation, and chat features
- `JIRA_BASE_URL`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN` — enables Jira integration
- `CONFLUENCE_BASE_URL` — Confluence base URL (defaults to `JIRA_BASE_URL`)
- `LANGSMITH_TRACING`, `LANGSMITH_ENDPOINT`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` — AI tracing
- `CUCUMBER_ACCESS_TOKEN`, `CUCUMBER_CLIENT_ID`, `CUCUMBER_UID` — temporary Cucumber Studio migration

**Required env vars (frontend):**
- `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`
- `APP_BASE_URL` — base URL for Auth0 callbacks
- `NEXT_PUBLIC_API_URL` — backend API URL (baked at Docker build time)

**Reference:**
- `backend/.env.example` — complete backend env template

## Webhooks & Callbacks

**Incoming:**
- None detected — no webhook receiver endpoints found

**Outgoing:**
- Jira: posting comments to issues via `JiraService` (test run results)
- Jira: uploading attachments/artifacts to issues

---

*Integration audit: 2026-04-09*
