# Backend Overview

**Framework**: NestJS 11  
**Runtime target**: Node.js 24+ workspace baseline  
**Entry point**: `backend/src/main.ts`  
**Base URL**: `http://localhost:3001/api/v1`

## Bootstrap

`main.ts` currently configures:

| Feature | Detail |
|---|---|
| Global prefix | `/api/v1` |
| Prefix exclusions | `GET /uploads/:key` (authenticated), `GET /health` (public) |
| CORS | `FRONTEND_URL` or `http://localhost:3000` |
| Validation | `ValidationPipe({ whitelist: true, transform: true })` |
| Response wrapper | `TransformInterceptor` |
| Exception formatting | `HttpExceptionFilter` |
| Swagger | `/api/docs` |

## Response Envelope

Current API responses are wrapped:

```json
{ "data": {}, "meta": { "timestamp": "..." } }
```

Paginated responses add paging fields into `meta`.

## Module Registry

Current `AppModule` imports:

- `ConfigModule`
- `CacheModule`
- `DatabaseModule`
- `GuardsModule`
- `AuditLogModule`
- `RolesModule`
- `EmbeddingModule`
- `JiraModule`
- `CucumberImportModule`
- `GenerationProfilesModule`
- `ProductKnowledgeModule`
- `AiGenerationModule`
- `AiChatModule`
- `UsersModule`
- `ProjectsModule`
- `FoldersModule`
- `TestCasesModule`
- `TagsModule`
- `TestRunsModule`
- `SchedulerModule`
- `ProjectBackupsModule`
- `PromptTemplatesModule`
- `TestSuitesModule`

## Database

Current database facts:

- TypeORM 0.3
- PostgreSQL + pgvector
- entity registration is centralized in `DatabaseModule`
- runtime uses `synchronize: false` with `migrationsRun: false`
- schema is applied out-of-band with Flyway (`make backend-migrate`, scripts in `backend/resources/sql`)

Current TypeORM entities include:

- `Project`
- `Folder`
- `TestCase`
- `TestCaseMetadata`
- `Tag`
- `TestRun`
- `TestRunItem`
- `TestRunArtifact`
- `TestRunSnapshot`
- `User`
- `ProjectMember`
- `Role`
- `GenerationProfile`
- `KnowledgeDocument`
- `AiChatSession`
- `AiChatMessage`
- `AiChatFeedback`
- `AuditLog`
- `ProjectBackup`
- `CucumberMigrationSkip`
- `PromptVersion`
- `PromptBlock`
- `ApiKey`
- `Schedule`
- `ScheduleExecution`
- `TestSuite`
- `TestSuiteWorkflow`
- `TestSuiteBambooPlan`

## Authentication Flow

Current backend auth uses Auth0 bearer-token verification.

Actual current flow:

1. frontend authenticates with Auth0
2. `frontend/src/app/layout.tsx` requests an Auth0 access token with the configured audience
3. the frontend API client sends `Authorization: Bearer <token>`
4. `JwtStrategy` validates the token signature, issuer, and audience using the Auth0 JWKS endpoint
5. `AuthGuard` stores the JWT payload on `req.jwtPayload`
6. backend loads the local user with `UsersService.findByAuth0Sub(payload.sub)`
7. `req.user` is populated for downstream guards and handlers
8. `@AllowNewUser()` is used on `POST /users/sync` so first-time users can be created before `req.user` exists

## Authorization

- `SuperAdmin` bypasses project scope checks
- `ProjectScopeGuard` resolves project ownership from route params or entity lookups
- `@RequireScope(scope, entityType?)` declares handler requirements

Entity-aware project resolution currently supports:

- `TestCase`
- `TestRun`
- `TestRunItem`
- `TestRunArtifact`
- `Tag`
- `GenerationProfile`
- `KnowledgeDocument`
- `AiChatSession`
- `AiChatMessage`

## AI Features

Current AI implementation:

- Default fallback model: `gemini-3.5-flash` (used when no system or personal model card is configured or enabled)
- AI generation and chat models can be customized via central or personal `LlmModelCard` configurations.
- Embedding model: `gemini-embedding-001`
- Embeddings back semantic test case search and knowledge retrieval.

## Current Notes

- Schema is managed with Flyway (`backend/resources/sql`, `make backend-migrate`). TypeORM is configured with `synchronize: false` and `migrationsRun: false` so the API never applies DDL at bootstrap.
- Swagger is enabled at `/api/docs` and currently advertises bearer auth, which matches the active JWT-based guard flow.
