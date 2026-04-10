# Testing

## Framework

- **Runner:** Jest 29 + ts-jest
- **Config location:** `backend/package.json` (jest config section)
- **Test roots:** covers both `src/` and `test/` directories
- **Frontend:** placeholder test script only — no actual tests

## Test Location

```
backend/test/
  folders/
    folders.controller.spec.ts
    folders.service.spec.ts
  generation-profiles/
    generation-profiles.controller.spec.ts
    generation-profiles.service.spec.ts
```

Tests live in `backend/test/<module>/` — **separate from source**, not co-located with implementation files.

## Coverage

**Only 2 of 15 backend modules have tests:**
- `folders`
- `generation-profiles`

**Untested modules (13):**
- `users`, `projects`, `test-cases`, `test-runs`, `tags`, `roles`
- `embedding`, `jira`, `ai-generation`, `ai-chat`
- `generation-profiles` (controller only partially)
- `product-knowledge`, `storage`, `audit-log`

**No frontend tests** — `frontend/package.json` has a placeholder test script.

**No integration or E2E tests.**

## Patterns

### Test Structure

```ts
describe('FoldersService', () => {
  let service: FoldersService;
  let repo: jest.Mocked<Repository<Folder>>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        FoldersService,
        {
          provide: getRepositoryToken(Folder),
          useValue: createMockRepo(),
        },
        {
          provide: CACHE_MANAGER,
          useValue: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
        },
      ],
    }).compile();

    service = module.get(FoldersService);
    repo = module.get(getRepositoryToken(Folder));
  });

  afterEach(() => jest.clearAllMocks());
});
```

### TypeORM Repository Mocking

```ts
// Use getRepositoryToken() from @nestjs/typeorm
{
  provide: getRepositoryToken(EntityName),
  useValue: {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    update: jest.fn(),
  },
}
```

### Cache Manager Mocking

```ts
{
  provide: CACHE_MANAGER,
  useValue: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}
```

### Guard Bypass in Controller Tests

Controllers use `ProjectScopeGuard` and `AuthGuard`. To bypass in tests, supply real dependencies:

```ts
await Test.createTestingModule({
  controllers: [FoldersController],
  providers: [
    FoldersService,
    DataSource,        // required by ProjectScopeGuard
    UsersService,      // required by ProjectScopeGuard
    Reflector,         // required by guards
    // ... other mocked providers
  ],
}).compile();
```

### Common Assertions

```ts
// Value equality
expect(result).toEqual({ id: 1, name: 'Folder' });
expect(result).toBe(true);

// Exception throwing
await expect(service.findOne(999)).rejects.toThrow(NotFoundException);

// Mock call verification
expect(repo.save).toHaveBeenCalledWith(
  expect.objectContaining({ name: 'New Folder', projectId: 1 })
);

// Actor verification
expect(repo.save).toHaveBeenCalledWith(
  expect.objectContaining({ createdBy: actor.id })
);
```

## Running Tests

```bash
# From repo root
npm run test

# Backend only
cd backend && npm test

# Watch mode
cd backend && npm run test:watch

# Coverage
cd backend && npm run test:cov
```

## Gaps & Recommendations

1. **13 backend modules untested** — highest risk: `test-cases`, `test-runs`, `ai-generation`
2. **No frontend tests** — component and hook tests missing entirely
3. **No integration tests** — auth flow, ProjectScopeGuard behavior, DB interactions untested end-to-end
4. **No E2E tests** — no API-level smoke tests
5. **Guard bypass approach** — controller tests supply real `DataSource`/`UsersService`/`Reflector` rather than using `overrideGuard` — fragile if guard dependencies change
