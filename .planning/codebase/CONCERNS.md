# Concerns

## Tech Debt

| # | Issue | Location | Severity |
|---|-------|----------|----------|
| 1 | `synchronize: true` in TypeORM config — auto-syncs schema on every boot, destructive in production | `backend/src/database/database.module.ts` | High |
| 2 | No migrations directory — schema changes have no audit trail or rollback path | entire backend | High |
| 3 | Deprecated `findByIds()` across 8 call sites — removed in TypeORM 0.4 | `test-cases`, `test-runs`, `tags`, `folders` services | Medium |
| 4 | In-process proposal cache — AI generation proposals stored in service memory, lost on restart | `backend/src/ai-generation/ai-generation.service.ts` | Medium |
| 5 | In-memory cache with no Redis backend — cache lost on restart, not shared across instances | `backend/src/app.module.ts` | Medium |
| 6 | `cucumber-import` module still wired into `AppModule` — temporary/experimental module never removed | `backend/src/app.module.ts` | Low |
| 7 | `status` and `priority` cast to `any` in TestCasesService — bypasses type safety | `backend/src/test-cases/test-cases.service.ts` | Low |

## Known Bugs

| Bug | Impact | Location |
|-----|--------|----------|
| Frontend production build fails on `@/types` type export issue | Cannot produce production frontend build | `frontend/src/types/index.ts` |
| `@testsaurus/shared` packaging breaks backend build/tests | Backend CI unreliable | `shared/` package |

## Security Concerns

| Concern | Details | Location |
|---------|---------|----------|
| Plaintext Jira/Confluence tokens stored in DB | Credentials stored unencrypted — exposure risk if DB is compromised | `backend/src/users/` entities |
| No rate limiting on AI endpoints | `/ai-generation` and `/ai-chat` endpoints have no throttling — abuse/cost risk | `backend/src/ai-generation/`, `ai-chat/` |
| Hardcoded S3 defaults | `us-east-1` and bucket name defaults hardcoded in config | `backend/src/storage/storage.service.ts` |
| Hardcoded DB password default | `'postgres'` used as default password in database config | `backend/src/database/database.module.ts` |

## Performance Bottlenecks

| Bottleneck | Details | Location |
|------------|---------|----------|
| Folder tree cache invalidation gap on moves | Moving a folder doesn't invalidate parent tree caches — stale data served | `backend/src/folders/folders.service.ts` |
| Full tag/metadata join on every list query | `TestCase` list queries eagerly load all tags and metadata rows | `backend/src/test-cases/test-cases.service.ts` |
| Blocking sequential re-embed loop | Re-embedding test cases happens sequentially in-process — blocks request thread | `backend/src/embedding/embedding.service.ts` |
| Untyped search results in TestRunDetail | Frontend re-fetches and re-processes search results on every keystroke without debounce | `frontend/src/components/test-runs/TestRunDetail.tsx` |

## Fragile Areas

| Area | Why Fragile | Location |
|------|------------|----------|
| `ProjectScopeGuard` param name sensitivity | Guard resolves project from `params.projectId` — routes using different param names silently 403 | `backend/src/common/guards/project-scope.guard.ts` |
| Unsafe `as any` casts in GlobalModals | Modal payload typed as `any` — no type safety for modal data passing | `frontend/src/app/GlobalModals.tsx` |
| No timeout on AI agent loop | AI chat loop has no max-turn limit — runaway agent possible | `backend/src/ai-chat/ai-chat.service.ts` |
| `alert()` for error feedback in TestRunDetail | Uses browser `alert()` for errors — blocks UI, bad UX, untestable | `frontend/src/components/test-runs/TestRunDetail.tsx` |

## Scaling Limits

| Limit | Details |
|-------|---------|
| Single-instance in-memory cache | NestJS cache is per-process — horizontal scaling will cause cache inconsistency |
| pgvector HNSW index built at runtime | Index creation not idempotent — concurrent deployments may conflict |

## Dependencies at Risk

| Dependency | Risk |
|-----------|------|
| `findByIds()` (TypeORM) | Deprecated — will break on TypeORM upgrade to 0.4+ |
| `pdf-parse` CommonJS workaround | Requires `require()` hack for ESM compatibility — fragile with bundler changes |

## Missing Critical Features

| Feature | Impact |
|---------|--------|
| No database migration system | Schema changes untracked; `synchronize: true` is a production footgun |
| No integration or E2E tests | Regressions in auth flow, guard behavior, and DB interactions undetectable |

## Test Coverage Gaps

- **14 of 15 backend modules untested** — only `folders` and `generation-profiles` have specs
- **`ProjectScopeGuard` untested** — most critical authorization path has zero coverage
- **Zero frontend tests** — all components, hooks, and API clients untested
