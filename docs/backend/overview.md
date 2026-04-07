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
| Prefix exclusions | `GET /uploads/:key`, `GET /health` |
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

## Database

Current database facts:

- TypeORM 0.3
- PostgreSQL + pgvector
- entity registration is centralized in `DatabaseModule`
- runtime still uses `synchronize: true`

Current TypeORM entities include:

- `Project`
- `Folder`
- `TestCase`
- `TestCaseMetadata`
- `Tag`
- `TestRun`
- `TestRunItem`
- `TestRunArtifact`
- `User`
- `ProjectMember`
- `Role`
- `GenerationProfile`
- `KnowledgeDocument`
- `AiChatSession`
- `AiChatMessage`
- `AiChatFeedback`
- `AuditLog`

## Authentication Flow

Current backend auth is not bearer-token verification.

Actual current flow:

1. frontend authenticates with Auth0
2. frontend syncs the user into backend storage
3. frontend sends `X-User-Sub`
4. `AuthGuard` reads `req.headers['x-user-sub']`
5. backend loads the user with `UsersService.findByAuth0Sub(sub)`
6. `req.user` is populated for downstream guards and handlers

This should be documented as the current implementation, even if it is later replaced.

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

- AI generation model: `gemini-3-flash-preview`
- AI chat model: `gemini-3-flash-preview`
- embeddings back semantic test case search and knowledge retrieval

## Current Notes

- migration scripts exist, but runtime schema management is still `synchronize: true`
- Swagger is enabled, but auth docs there do not fully match the current `X-User-Sub` backend guard behavior
