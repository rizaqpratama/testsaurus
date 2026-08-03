# Test Cases Tree Lazy Loading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the project Test Cases tree page so it shows all test cases in a large project (currently hardcapped at 1000) and loads fast, by lazy-loading each folder's test cases on expand instead of fetching the whole project up front.

**Architecture:** Add a lightweight backend endpoint that returns per-folder test case counts (no joins, no entity hydration). On the frontend, `ProjectTree` stops receiving a full `testCases` array; it lazy-loads a folder's test cases the first time it's expanded (via the existing paginated `GET /folders/:folderId/test-cases`), and the search box switches from an in-memory filter to a server-side call against the existing `GET /test-cases?q=` search endpoint so matches in never-expanded folders still surface.

**Tech Stack:** NestJS + TypeORM (backend), Next.js + React 19 + Vitest + Testing Library (frontend).

**Spec:** `docs/superpowers/specs/2026-07-09-test-cases-tree-lazy-loading-design.md`

## Global Constraints

- Scope is limited to the project Test Cases tree page (`test-cases/page.tsx` + `ProjectTree.tsx`). The folder-detail page (`limit: 500`) and the new-test-run picker (`limit: 1000`) share the same hardcoded-limit pattern but are explicitly out of scope — do not touch them.
- Per-folder load cap: 1000 (`FOLDER_LOAD_LIMIT`).
- Search result cap: 100 (`SEARCH_RESULT_LIMIT`).
- Search debounce: 300ms (`SEARCH_DEBOUNCE_MS`).
- The new counts endpoint is intentionally **uncached** (cheap group-by query; avoids new cache-invalidation coupling with `test-cases.service.ts`).
- Backend tests use Vitest with global `vi` (no import needed) — see existing `folders.service.spec.ts` / `folders.controller.spec.ts` for the pattern.
- Frontend tests use Vitest + `@testing-library/react` v16 (`renderHook` is available directly from `@testing-library/react`).
- Run backend tests with: `npm --prefix backend run test -- <path>`
- Run frontend tests with: `npm --prefix frontend run test -- <path>`

---

### Task 1: Backend — per-folder test-case counts endpoint

**Files:**
- Modify: `backend/src/folders/folders.service.ts`
- Modify: `backend/src/folders/folders.controller.ts`
- Modify: `backend/src/folders/folders.service.spec.ts`
- Modify: `backend/src/folders/folders.controller.spec.ts`

**Interfaces:**
- Produces: `FoldersService.getTestCaseCountsByFolder(projectId: number): Promise<Record<number, number>>`
- Produces: `GET /projects/:projectId/folders/test-case-counts` → `Record<number, number>` (wrapped by the existing `TransformInterceptor` into `{ data, meta }`)

- [ ] **Step 1: Write the failing service test**

Add `createQueryBuilder: vi.fn()` to the `mockTestCaseRepo` object literal near the top of the file:

```ts
  const mockTestCaseRepo = {
    find: vi.fn(),
    delete: vi.fn(),
    createQueryBuilder: vi.fn(),
  };
```

Then add this `describe` block immediately before the final closing `});` of the outer `describe('FoldersService', ...)` block (i.e. right after the `describe('remove', ...)` block ends):

```ts
  describe('getTestCaseCountsByFolder', () => {
    const makeQueryBuilder = (rows: { folderId: number; count: string }[]) => ({
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      groupBy: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue(rows),
    });

    it('returns a map of folderId to test case count', async () => {
      const qb = makeQueryBuilder([
        { folderId: 1, count: '3' },
        { folderId: 2, count: '12' },
      ]);
      mockTestCaseRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getTestCaseCountsByFolder(1);

      expect(result).toEqual({ 1: 3, 2: 12 });
      expect(qb.where).toHaveBeenCalledWith('tc.projectId = :projectId', { projectId: 1 });
      expect(qb.andWhere).toHaveBeenCalledWith('tc.folderId IS NOT NULL');
      expect(qb.groupBy).toHaveBeenCalledWith('tc.folderId');
    });

    it('returns an empty object when the project has no test cases', async () => {
      const qb = makeQueryBuilder([]);
      mockTestCaseRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getTestCaseCountsByFolder(1);

      expect(result).toEqual({});
    });
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix backend run test -- src/folders/folders.service.spec.ts`
Expected: FAIL with something like "service.getTestCaseCountsByFolder is not a function"

- [ ] **Step 3: Implement the service method**

In `backend/src/folders/folders.service.ts`, add this method directly after `findTree` (before `findOne`):

```ts
  async getTestCaseCountsByFolder(projectId: number): Promise<Record<number, number>> {
    const rows = await this.testCaseRepo
      .createQueryBuilder('tc')
      .select('tc.folderId', 'folderId')
      .addSelect('COUNT(*)', 'count')
      .where('tc.projectId = :projectId', { projectId })
      .andWhere('tc.folderId IS NOT NULL')
      .groupBy('tc.folderId')
      .getRawMany<{ folderId: number; count: string }>();

    const counts: Record<number, number> = {};
    for (const row of rows) {
      counts[row.folderId] = parseInt(row.count, 10);
    }
    return counts;
  }
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm --prefix backend run test -- src/folders/folders.service.spec.ts`
Expected: PASS (12 tests)

- [ ] **Step 5: Write the failing controller test**

Add `getTestCaseCountsByFolder: vi.fn()` to the `mockService` object literal:

```ts
  const mockService = {
    findTree: vi.fn(),
    findOneWithRelations: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    getTestCaseCountsByFolder: vi.fn(),
  };
```

Then add this `describe` block after the `describe('findTree', ...)` block (before `describe('findOne', ...)`):

```ts
  describe('getTestCaseCounts', () => {
    it('should call service.getTestCaseCountsByFolder with projectId', async () => {
      const projectId = 1;
      const expectedCounts = { 1: 3, 2: 12 };
      mockService.getTestCaseCountsByFolder.mockResolvedValue(expectedCounts);

      const result = await controller.getTestCaseCounts(projectId);

      expect(result).toBe(expectedCounts);
      expect(mockService.getTestCaseCountsByFolder).toHaveBeenCalledWith(projectId);
    });
  });
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `npm --prefix backend run test -- src/folders/folders.controller.spec.ts`
Expected: FAIL with "controller.getTestCaseCounts is not a function"

- [ ] **Step 7: Implement the controller route**

In `backend/src/folders/folders.controller.ts`, add this route directly after `findTree` and **before** `findOne` (literal path must precede the `:id` dynamic route):

```ts
  @Get('test-case-counts')
  @RequireScope(Scope.READ_FOLDERS)
  getTestCaseCounts(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.getTestCaseCountsByFolder(projectId);
  }
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `npm --prefix backend run test -- src/folders/folders.controller.spec.ts`
Expected: PASS (7 tests)

- [ ] **Step 9: Commit**

```bash
git add backend/src/folders/folders.service.ts backend/src/folders/folders.controller.ts backend/src/folders/folders.service.spec.ts backend/src/folders/folders.controller.spec.ts
git commit -m "$(cat <<'EOF'
Add per-folder test-case counts endpoint

Lightweight GROUP BY query (no joins) so the test-cases tree can show
folder counts and a project total without loading full test case rows.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Frontend — `foldersApi.getTestCaseCounts` API client method

**Files:**
- Modify: `frontend/src/lib/api/folders.ts`
- Modify: `frontend/src/lib/api/folders.test.ts`

**Interfaces:**
- Consumes: `GET /projects/:projectId/folders/test-case-counts` (Task 1)
- Produces: `foldersApi.getTestCaseCounts(projectId: number) => Promise<ApiResponse<Record<number, number>>>`

- [ ] **Step 1: Write the failing test**

In `frontend/src/lib/api/folders.test.ts`, add this test after the `get calls GET /projects/:id/folders/:id` test:

```ts
  it('getTestCaseCounts calls GET /projects/:id/folders/test-case-counts', () => {
    foldersApi.getTestCaseCounts(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/folders/test-case-counts');
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix frontend run test -- src/lib/api/folders.test.ts`
Expected: FAIL with "foldersApi.getTestCaseCounts is not a function"

- [ ] **Step 3: Implement the API client method**

In `frontend/src/lib/api/folders.ts`, add this method to the `foldersApi` object, directly after `getTree`:

```ts
  getTestCaseCounts: (projectId: number) =>
    api.get<ApiResponse<Record<number, number>>>(`/projects/${projectId}/folders/test-case-counts`),
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm --prefix frontend run test -- src/lib/api/folders.test.ts`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api/folders.ts frontend/src/lib/api/folders.test.ts
git commit -m "$(cat <<'EOF'
Add foldersApi.getTestCaseCounts client method

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Frontend — `useFolderTestCases` hook (lazy per-folder loading)

**Files:**
- Create: `frontend/src/components/test-cases/hooks/useFolderTestCases.ts`
- Create: `frontend/src/components/test-cases/hooks/useFolderTestCases.test.ts`

**Interfaces:**
- Consumes: `testCasesApi.listByFolder(folderId, { limit }) => Promise<PaginatedResponse<TestCase>>` (existing), `foldersApi.getTestCaseCounts(projectId)` (Task 2)
- Produces (consumed by Task 5):
  ```ts
  export const FOLDER_LOAD_LIMIT = 1000;
  export interface UseFolderTestCasesResult {
    counts: Record<number, number>;
    loadedTests: Map<number, TestCase[]>;
    loadingFolderIds: Set<number>;
    failedFolderIds: Set<number>;
    loadFolder: (folderId: number) => Promise<void>;
    refreshCounts: () => Promise<void>;
    refreshLoadedFolders: (extraFolderIds?: number[]) => Promise<void>;
  }
  export function useFolderTestCases(projectId: number, initialCounts: Record<number, number>): UseFolderTestCasesResult;
  ```

- [ ] **Step 1: Write the failing test**

Create `frontend/src/components/test-cases/hooks/useFolderTestCases.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFolderTestCases } from './useFolderTestCases';
import type { TestCase } from '@/types';

const { mockListByFolder, mockGetTestCaseCounts } = vi.hoisted(() => ({
  mockListByFolder: vi.fn(),
  mockGetTestCaseCounts: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { listByFolder: mockListByFolder },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTestCaseCounts: mockGetTestCaseCounts },
}));

const mockTc = (id: number, folderId: number): TestCase =>
  ({
    id,
    title: `TC ${id}`,
    folderId,
    projectId: 1,
    status: 'draft',
    priority: 'medium',
    automationTestCoverage: 'manual',
    isEmbedded: false,
    tags: [],
    metadata: [],
    content: '',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
  } as TestCase);

describe('useFolderTestCases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts with the initial counts and no loaded folders', () => {
    const { result } = renderHook(() => useFolderTestCases(1, { 1: 5 }));
    expect(result.current.counts).toEqual({ 1: 5 });
    expect(result.current.loadedTests.size).toBe(0);
  });

  it("loadFolder fetches and stores that folder's test cases", async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTc(1, 10)] });
    const { result } = renderHook(() => useFolderTestCases(1, {}));

    await act(async () => {
      await result.current.loadFolder(10);
    });

    expect(mockListByFolder).toHaveBeenCalledWith(10, { limit: 1000 });
    expect(result.current.loadedTests.get(10)).toEqual([mockTc(1, 10)]);
    expect(result.current.loadingFolderIds.has(10)).toBe(false);
  });

  it('marks a folder as failed when the fetch rejects', async () => {
    mockListByFolder.mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() => useFolderTestCases(1, {}));

    await act(async () => {
      await result.current.loadFolder(10);
    });

    expect(result.current.failedFolderIds.has(10)).toBe(true);
    expect(result.current.loadedTests.has(10)).toBe(false);
  });

  it('refreshLoadedFolders re-fetches counts and every already-loaded folder', async () => {
    mockListByFolder.mockResolvedValue({ data: [] });
    mockGetTestCaseCounts.mockResolvedValue({ data: { 10: 2, 20: 1 } });
    const { result } = renderHook(() => useFolderTestCases(1, {}));

    await act(async () => {
      await result.current.loadFolder(10);
    });
    mockListByFolder.mockClear();

    await act(async () => {
      await result.current.refreshLoadedFolders([20]);
    });

    expect(mockGetTestCaseCounts).toHaveBeenCalledWith(1);
    expect(mockListByFolder).toHaveBeenCalledWith(10, { limit: 1000 });
    expect(mockListByFolder).toHaveBeenCalledWith(20, { limit: 1000 });
    expect(result.current.counts).toEqual({ 10: 2, 20: 1 });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix frontend run test -- src/components/test-cases/hooks/useFolderTestCases.test.ts`
Expected: FAIL (module `./useFolderTestCases` does not exist)

- [ ] **Step 3: Implement the hook**

Create `frontend/src/components/test-cases/hooks/useFolderTestCases.ts`:

```ts
import { useCallback, useEffect, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import type { TestCase } from '@/types';

export const FOLDER_LOAD_LIMIT = 1000;

export interface UseFolderTestCasesResult {
  counts: Record<number, number>;
  loadedTests: Map<number, TestCase[]>;
  loadingFolderIds: Set<number>;
  failedFolderIds: Set<number>;
  loadFolder: (folderId: number) => Promise<void>;
  refreshCounts: () => Promise<void>;
  refreshLoadedFolders: (extraFolderIds?: number[]) => Promise<void>;
}

export function useFolderTestCases(
  projectId: number,
  initialCounts: Record<number, number>,
): UseFolderTestCasesResult {
  const [counts, setCounts] = useState<Record<number, number>>(initialCounts);
  useEffect(() => {
    setCounts(initialCounts);
  }, [initialCounts]);

  const [loadedTests, setLoadedTests] = useState<Map<number, TestCase[]>>(new Map());
  const [loadingFolderIds, setLoadingFolderIds] = useState<Set<number>>(new Set());
  const [failedFolderIds, setFailedFolderIds] = useState<Set<number>>(new Set());

  const loadFolder = useCallback((folderId: number): Promise<void> => {
    setLoadingFolderIds((prev) => new Set(prev).add(folderId));
    setFailedFolderIds((prev) => {
      if (!prev.has(folderId)) return prev;
      const next = new Set(prev);
      next.delete(folderId);
      return next;
    });
    return testCasesApi
      .listByFolder(folderId, { limit: FOLDER_LOAD_LIMIT })
      .then((res) => {
        setLoadedTests((prev) => new Map(prev).set(folderId, res.data));
      })
      .catch(() => {
        setFailedFolderIds((prev) => new Set(prev).add(folderId));
      })
      .finally(() => {
        setLoadingFolderIds((prev) => {
          const next = new Set(prev);
          next.delete(folderId);
          return next;
        });
      });
  }, []);

  const refreshCounts = useCallback(async () => {
    const res = await foldersApi.getTestCaseCounts(projectId);
    setCounts(res.data);
  }, [projectId]);

  const refreshLoadedFolders = useCallback(
    async (extraFolderIds: number[] = []) => {
      const ids = new Set<number>([...loadedTests.keys(), ...extraFolderIds]);
      await Promise.all([refreshCounts(), ...[...ids].map((id) => loadFolder(id))]);
    },
    [loadedTests, refreshCounts, loadFolder],
  );

  return { counts, loadedTests, loadingFolderIds, failedFolderIds, loadFolder, refreshCounts, refreshLoadedFolders };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm --prefix frontend run test -- src/components/test-cases/hooks/useFolderTestCases.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/test-cases/hooks/useFolderTestCases.ts frontend/src/components/test-cases/hooks/useFolderTestCases.test.ts
git commit -m "$(cat <<'EOF'
Add useFolderTestCases hook for lazy per-folder loading

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Frontend — `useTestCaseSearch` hook (server-side search)

**Files:**
- Create: `frontend/src/components/test-cases/hooks/useTestCaseSearch.ts`
- Create: `frontend/src/components/test-cases/hooks/useTestCaseSearch.test.ts`

**Interfaces:**
- Consumes: `testCasesApi.search({ projectId, q, limit }) => Promise<PaginatedResponse<TestCase>>` (existing)
- Produces (consumed by Task 5):
  ```ts
  export const SEARCH_DEBOUNCE_MS = 300;
  export const SEARCH_RESULT_LIMIT = 100;
  export interface UseTestCaseSearchResult {
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    searchResults: TestCase[] | null;
    searchLoading: boolean;
    searchTruncated: boolean;
  }
  export function useTestCaseSearch(projectId: number): UseTestCaseSearchResult;
  ```

- [ ] **Step 1: Write the failing test**

Create `frontend/src/components/test-cases/hooks/useTestCaseSearch.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTestCaseSearch } from './useTestCaseSearch';
import type { TestCase } from '@/types';

const { mockSearch } = vi.hoisted(() => ({ mockSearch: vi.fn() }));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { search: mockSearch },
}));

const mockTc = (id: number): TestCase =>
  ({
    id,
    title: `TC ${id}`,
    folderId: 1,
    projectId: 1,
    status: 'draft',
    priority: 'medium',
    automationTestCoverage: 'manual',
    isEmbedded: false,
    tags: [],
    metadata: [],
    content: '',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
  } as TestCase);

describe('useTestCaseSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns null results when the query is empty', () => {
    const { result } = renderHook(() => useTestCaseSearch(1));
    expect(result.current.searchResults).toBeNull();
  });

  it('debounces and calls the search API 300ms after typing stops', async () => {
    mockSearch.mockResolvedValue({ data: [mockTc(1)] });
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    expect(mockSearch).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, q: 'login', limit: 100 });
    expect(result.current.searchResults).toEqual([mockTc(1)]);
  });

  it('marks results as truncated when exactly the result limit comes back', async () => {
    const fullPage = Array.from({ length: 100 }, (_, i) => mockTc(i));
    mockSearch.mockResolvedValue({ data: fullPage });
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(result.current.searchTruncated).toBe(true);
  });

  it('clears results when the query is cleared', async () => {
    mockSearch.mockResolvedValue({ data: [mockTc(1)] });
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(result.current.searchResults).not.toBeNull();

    act(() => {
      result.current.setSearchQuery('');
    });

    expect(result.current.searchResults).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix frontend run test -- src/components/test-cases/hooks/useTestCaseSearch.test.ts`
Expected: FAIL (module `./useTestCaseSearch` does not exist)

- [ ] **Step 3: Implement the hook**

Create `frontend/src/components/test-cases/hooks/useTestCaseSearch.ts`:

```ts
import { useEffect, useRef, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';

export const SEARCH_DEBOUNCE_MS = 300;
export const SEARCH_RESULT_LIMIT = 100;

export interface UseTestCaseSearchResult {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: TestCase[] | null;
  searchLoading: boolean;
  searchTruncated: boolean;
}

export function useTestCaseSearch(projectId: number): UseTestCaseSearchResult {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TestCase[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setSearchLoading(true);

    const timer = setTimeout(() => {
      testCasesApi
        .search({ projectId, q: trimmed, limit: SEARCH_RESULT_LIMIT })
        .then((res) => {
          if (requestIdRef.current !== requestId) return;
          setSearchResults(res.data);
          setSearchLoading(false);
        })
        .catch(() => {
          if (requestIdRef.current !== requestId) return;
          setSearchResults([]);
          setSearchLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, projectId]);

  return {
    searchQuery,
    setSearchQuery,
    searchResults,
    searchLoading,
    searchTruncated: (searchResults?.length ?? 0) === SEARCH_RESULT_LIMIT,
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm --prefix frontend run test -- src/components/test-cases/hooks/useTestCaseSearch.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/test-cases/hooks/useTestCaseSearch.ts frontend/src/components/test-cases/hooks/useTestCaseSearch.test.ts
git commit -m "$(cat <<'EOF'
Add useTestCaseSearch hook for server-side test case search

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: `ProjectTree.tsx` — consume the hooks, drop the full `testCases` prop

This is the core task. It replaces the "fetch everything up front" data model with lazy
per-folder loading and server-side search, and rewires every mutation flow (delete, move,
bulk actions) to invalidate only what's affected instead of reloading the whole page.

**Files:**
- Modify: `frontend/src/components/test-cases/ProjectTree.tsx`
- Modify: `frontend/src/components/test-cases/ProjectTree.test.tsx`

**Interfaces:**
- Consumes: `useFolderTestCases` (Task 3), `useTestCaseSearch` (Task 4), `testCasesApi.listByFolder`/`.search` (existing)
- Produces: `<ProjectTree folders={Folder[]} counts={Record<number, number>} projectId={number} testSuiteId={number} onRefresh={() => void} />` (drops the old `testCases: TestCase[]` prop — consumed by Task 6/page.tsx)

- [ ] **Step 1: Replace `ProjectTree.test.tsx` with the new test suite (write failing tests)**

Overwrite the full contents of `frontend/src/components/test-cases/ProjectTree.test.tsx` with:

```tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ProjectTree from './ProjectTree';
import type { Folder, TestCase } from '@/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const { mockDelete, mockListByFolder, mockCreate, mockUpdate, mockSearch } = vi.hoisted(() => ({
  mockDelete: vi.fn(),
  mockListByFolder: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockSearch: vi.fn(),
}));

const { mockFolderCreate, mockFolderDelete, mockFolderUpdate, mockGetTestCaseCounts } = vi.hoisted(() => ({
  mockFolderCreate: vi.fn(),
  mockFolderDelete: vi.fn(),
  mockFolderUpdate: vi.fn(),
  mockGetTestCaseCounts: vi.fn(),
}));

const { mockListByProject, mockTagCreate } = vi.hoisted(() => ({
  mockListByProject: vi.fn(),
  mockTagCreate: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    delete: mockDelete,
    listByFolder: mockListByFolder,
    create: mockCreate,
    update: mockUpdate,
    search: mockSearch,
  },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    create: mockFolderCreate,
    delete: mockFolderDelete,
    update: mockFolderUpdate,
    getTestCaseCounts: mockGetTestCaseCounts,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: { listByProject: mockListByProject, create: mockTagCreate },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(() => ({
    openSplitView: vi.fn(),
  })),
}));

vi.mock('@/components/folders/FolderForm', () => ({
  default: vi.fn(({ onSuccess, onCancel }) => (
    <div data-testid="folder-form">
      <button onClick={onSuccess}>Create Folder</button>
      <button onClick={onCancel}>Cancel</button>
    </div>
  )),
}));

vi.mock('@/components/ai/GenerateFromJiraModal', () => ({
  default: vi.fn(({ open, onClose }) =>
    open ? <div data-testid="generate-modal"><button onClick={onClose}>Close</button></div> : null
  ),
}));

const mockFolders: Folder[] = [
  {
    id: 1,
    name: 'Auth',
    projectId: 1,
    testSuiteId: 1,
    parentId: null,
    position: 0,
    children: [],
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
  },
];

const mockTestCase: TestCase = {
  id: 1,
  title: 'Login Test',
  status: 'active',
  priority: 'high',
  automationTestCoverage: 'auto',
  folderId: 1,
  tags: [{ id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 }],
  updatedAt: '2024-01-15T10:00:00Z',
  content: '',
  metadata: [],
  isEmbedded: false,
  createdAt: '2024-01-15T10:00:00Z',
  projectId: 1,
  refId: 'TC-001',
};

describe('ProjectTree', () => {
  const mockOnRefresh = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockListByProject.mockResolvedValue({ data: [] });
    mockListByFolder.mockResolvedValue({ data: [] });
    mockGetTestCaseCounts.mockResolvedValue({ data: {} });
    mockSearch.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  it('renders folder tree header', async () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getAllByText('Folders')[0]).toBeTruthy();
    await waitFor(() => expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000 }));
  });

  it('renders folders', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getByText('Auth')).toBeTruthy();
  });

  it('lazily loads and renders test cases when a depth-0 folder auto-expands', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000 });
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
  });

  it('does not re-fetch a folder that is already loaded when it is re-expanded', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByText('Auth'));

    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(1);
  });

  it('shows a retry option when a folder fails to load, and reloads on retry', async () => {
    mockListByFolder
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({ data: [mockTestCase] });

    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    await waitFor(() => expect(screen.getByText('Retry')).toBeTruthy());
    fireEvent.click(screen.getByText('Retry'));

    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(2);
  });

  it('shows empty state when no folders', () => {
    render(<ProjectTree folders={[]} counts={{}} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getByText('No folders yet')).toBeTruthy();
  });

  it('has New Folder button', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getAllByText('New Folder')[0]).toBeTruthy();
  });

  it('has Generate button', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getAllByText('Generate')[0]).toBeTruthy();
  });

  it('shows test case refId', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('TC-001')).toBeTruthy());
  });

  it('opens root folder form from New Folder', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    fireEvent.click(screen.getAllByText('New Folder')[0]);
    expect(screen.getByTestId('folder-form')).toBeTruthy();
  });

  it('opens generate modal from Generate button', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    fireEvent.click(screen.getAllByText('Generate')[0]);
    expect(screen.getByTestId('generate-modal')).toBeTruthy();
  });

  it('shows and clears selection bar when selecting a folder with no test cases', async () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(mockListByFolder).toHaveBeenCalled());

    const selectButtons = screen.getAllByRole('button', { name: 'Select' });
    fireEvent.click(selectButtons[0]);
    expect(screen.getByText(/item.*selected/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('1 item selected')).toBeNull();
  });

  it('calls refresh when root folder form succeeds', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    fireEvent.click(screen.getAllByText('New Folder')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Create Folder' }));
    expect(mockOnRefresh).toHaveBeenCalled();
  });

  it('selecting a folder selects its branch and enables coverage action', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[0]);
    expect(screen.getByRole('button', { name: 'Coverage…' }).hasAttribute('disabled')).toBe(false);
  });

  it('bulk delete only deletes the top-level selected folder when the branch is selected', async () => {
    const nestedFolders: Folder[] = [
      {
        id: 1,
        name: 'Auth',
        projectId: 1,
        testSuiteId: 1,
        parentId: null,
        position: 0,
        children: [
          {
            id: 2,
            name: 'Login',
            projectId: 1,
            testSuiteId: 1,
            parentId: 1,
            position: 0,
            children: [],
            createdAt: '2024-01-15T10:00:00Z',
            updatedAt: '2024-01-15T10:00:00Z',
          },
        ],
        createdAt: '2024-01-15T10:00:00Z',
        updatedAt: '2024-01-15T10:00:00Z',
      },
    ];

    mockFolderDelete.mockResolvedValue(undefined);

    render(<ProjectTree folders={nestedFolders} counts={{}} projectId={1} onRefresh={mockOnRefresh} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(mockFolderDelete).toHaveBeenCalledTimes(1);
      expect(mockOnRefresh).toHaveBeenCalled();
      expect(screen.queryByTestId('confirm-dialog-confirm')).toBeNull();
    });
  });

  it('enables coverage action when test case is selected', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    const selectButtons = screen.getAllByRole('button', { name: 'Select' });
    fireEvent.click(selectButtons[1]);
    expect(screen.getByRole('button', { name: 'Coverage…' }).hasAttribute('disabled')).toBe(false);
  });

  it('select-all only selects test cases from folders that are already loaded', async () => {
    const nestedFolders: Folder[] = [
      {
        id: 1,
        name: 'Auth',
        projectId: 1,
        testSuiteId: 1,
        parentId: null,
        position: 0,
        children: [
          {
            id: 2,
            name: 'Login',
            projectId: 1,
            testSuiteId: 1,
            parentId: 1,
            position: 0,
            children: [],
            createdAt: '2024-01-15T10:00:00Z',
            updatedAt: '2024-01-15T10:00:00Z',
          },
        ],
        createdAt: '2024-01-15T10:00:00Z',
        updatedAt: '2024-01-15T10:00:00Z',
      },
    ];
    const rootTestCase: TestCase = { ...mockTestCase, id: 1, folderId: 1 };
    const nestedTestCase: TestCase = { ...mockTestCase, id: 2, title: 'Nested test', folderId: 2 };
    mockListByFolder.mockImplementation((folderId: number) =>
      Promise.resolve({ data: folderId === 1 ? [rootTestCase] : [nestedTestCase] }),
    );

    render(<ProjectTree folders={nestedFolders} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    // Only the depth-0 "Auth" folder auto-expands and loads; "Login" (depth 1) stays collapsed.
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(1);
    expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000 });

    // Buttons in DOM order: [0] Auth folder checkbox, [1] Login folder checkbox, [2] Login Test tc checkbox.
    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[2]);
    fireEvent.click(screen.getByText('Select all shown'));

    expect(screen.getByText(/1 test case selected/i)).toBeTruthy();
  });

  it('search surfaces a matching test case in a folder that was never expanded', async () => {
    const collapsedChildFolder: Folder = {
      id: 2,
      name: 'Login',
      projectId: 1,
      testSuiteId: 1,
      parentId: 1,
      position: 0,
      children: [],
      createdAt: '2024-01-15T10:00:00Z',
      updatedAt: '2024-01-15T10:00:00Z',
    };
    const nestedFolders: Folder[] = [{ ...mockFolders[0], children: [collapsedChildFolder] }];
    const matchInCollapsedFolder: TestCase = { ...mockTestCase, id: 99, title: 'Reset password', folderId: 2 };
    mockListByFolder.mockResolvedValue({ data: [] });
    mockSearch.mockResolvedValue({ data: [matchInCollapsedFolder] });

    render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    fireEvent.change(screen.getByPlaceholderText('Search test cases…'), { target: { value: 'reset' } });

    await waitFor(() => expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, q: 'reset', limit: 100 }));
    await waitFor(() => expect(screen.getByText('Reset password')).toBeTruthy());
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm --prefix frontend run test -- src/components/test-cases/ProjectTree.test.tsx`
Expected: FAIL (type errors / missing `counts` prop / old component still expects `testCases`)

- [ ] **Step 3: Update the imports at the top of `ProjectTree.tsx`**

Old:
```tsx
'use client';

import { useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, FolderPlus, Sparkles } from 'lucide-react';
import type { Folder, TestCase } from '@/types';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import FolderForm from '@/components/folders/FolderForm';
import BulkActionBar from '@/components/test-cases/BulkActionBar';
import FolderPicker from '@/components/folders/FolderPicker';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import type { Tag } from '@/types';
import { useAppStore } from '@/store';
```

New:
```tsx
'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, FolderPlus, Sparkles } from 'lucide-react';
import type { Folder, TestCase } from '@/types';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import FolderForm from '@/components/folders/FolderForm';
import BulkActionBar from '@/components/test-cases/BulkActionBar';
import FolderPicker from '@/components/folders/FolderPicker';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import type { Tag } from '@/types';
import { useAppStore } from '@/store';
import { useFolderTestCases } from './hooks/useFolderTestCases';
import { useTestCaseSearch } from './hooks/useTestCaseSearch';
```

- [ ] **Step 4: Update `TestCaseRow`'s props and delete handler**

Old:
```tsx
function TestCaseRow({
  tc,
  projectId,
  depth,
  onRefresh,
  onDragStart,
  onDragEnd,
  isDragging,
  isSelected,
  onToggleSelect,
}: {
  tc: TestCase;
  projectId: number;
  depth: number;
  onRefresh: () => void;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  isDragging: boolean;
  isSelected: boolean;
  onToggleSelect: (info: SelectionInfo) => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const openSplitView = useAppStore((s) => s.openSplitView);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await testCasesApi.delete(tc.id);
      onRefresh();
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };
```

New:
```tsx
function TestCaseRow({
  tc,
  projectId,
  depth,
  onMutated,
  onDragStart,
  onDragEnd,
  isDragging,
  isSelected,
  onToggleSelect,
}: {
  tc: TestCase;
  projectId: number;
  depth: number;
  onMutated: (folderIds: number[]) => void;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  isDragging: boolean;
  isSelected: boolean;
  onToggleSelect: (info: SelectionInfo) => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const openSplitView = useAppStore((s) => s.openSplitView);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await testCasesApi.delete(tc.id);
      onMutated(tc.folderId != null ? [tc.folderId] : []);
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };
```

- [ ] **Step 5: Update `FolderNode`'s props interface**

Old:
```tsx
function FolderNode({
  folder,
  tcMap,
  projectId,
  depth,
  selectedFolderId,
  onSelectFolder,
  onRefresh,
  dragState,
  dropTarget,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  selectedItems,
  onToggleSelect,
  onImportComplete,
  searchQuery,
}: {
  folder: Folder;
  tcMap: Map<number, TestCase[]>;
  projectId: number;
  depth: number;
  selectedFolderId: number | null;
  onSelectFolder: (id: number | null) => void;
  onRefresh: () => void;
  dragState: DragState | null;
  dropTarget: number | null;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
  selectedItems: Map<string, SelectionInfo>;
  onToggleSelect: (info: SelectionInfo) => void;
  onImportComplete: (summary: ImportSummary) => void;
  searchQuery: string;
}) {
```

New:
```tsx
function FolderNode({
  folder,
  tcMap,
  counts,
  loadingFolderIds,
  failedFolderIds,
  loadFolder,
  projectId,
  depth,
  selectedFolderId,
  onSelectFolder,
  onRefresh,
  onMutated,
  dragState,
  dropTarget,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  selectedItems,
  onToggleSelect,
  onImportComplete,
  isSearching,
}: {
  folder: Folder;
  tcMap: Map<number, TestCase[]>;
  counts: Record<number, number>;
  loadingFolderIds: Set<number>;
  failedFolderIds: Set<number>;
  loadFolder: (folderId: number) => void;
  projectId: number;
  depth: number;
  selectedFolderId: number | null;
  onSelectFolder: (id: number | null) => void;
  onRefresh: () => void;
  onMutated: (folderIds: number[]) => void;
  dragState: DragState | null;
  dropTarget: number | null;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
  selectedItems: Map<string, SelectionInfo>;
  onToggleSelect: (info: SelectionInfo) => void;
  onImportComplete: (summary: ImportSummary) => void;
  isSearching: boolean;
}) {
```

- [ ] **Step 6: Add the lazy-load trigger effect and switch counts/visibility derivation**

Old:
```tsx
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tests = tcMap.get(folder.id) || [];
  const hasChildren = (folder.children?.length ?? 0) > 0 || tests.length > 0;
  const isSelected = selectedFolderId === folder.id;
  const isFiltering = selectedFolderId !== null;
  const visibleTests = searchQuery
    ? tests.filter((tc) => matchesSearch(tc, searchQuery))
    : isFiltering ? (isSelected ? tests : []) : tests;
  const isDropTarget = dropTarget === folder.id;
  const isDraggingThis = dragState?.items.some(i => i.type === 'folder' && i.id === folder.id) ?? false;
  const isFolderSelected = selectedItems.has(`folder-${folder.id}`);
```

New:
```tsx
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLoading = loadingFolderIds.has(folder.id);
  const hasFailed = failedFolderIds.has(folder.id);

  useEffect(() => {
    if (expanded && !tcMap.has(folder.id) && !isLoading && !hasFailed && !isSearching) {
      loadFolder(folder.id);
    }
  }, [expanded, folder.id, tcMap, isLoading, hasFailed, isSearching, loadFolder]);

  const tests = tcMap.get(folder.id) || [];
  const folderTestCount = isSearching ? tests.length : (counts[folder.id] ?? 0);
  const hasChildren = (folder.children?.length ?? 0) > 0 || folderTestCount > 0;
  const isSelected = selectedFolderId === folder.id;
  const isFiltering = selectedFolderId !== null;
  const visibleTests = isSearching
    ? tests
    : isFiltering ? (isSelected ? tests : []) : tests;
  const isDropTarget = dropTarget === folder.id;
  const isDraggingThis = dragState?.items.some(i => i.type === 'folder' && i.id === folder.id) ?? false;
  const isFolderSelected = selectedItems.has(`folder-${folder.id}`);
```

- [ ] **Step 7: Update the search-visibility early return**

Old:
```tsx
  if (searchQuery && !folderHasVisibleContent(folder, tcMap, searchQuery)) return null;
```

New:
```tsx
  if (isSearching && !folderHasVisibleContent(folder, tcMap)) return null;
```

- [ ] **Step 8: Update the hover test-count display**

Old:
```tsx
        {/* Test count on hover */}
        {!importing && !exporting && (
          <span className="text-xs text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 transition-opacity">
            {tests.length} {tests.length === 1 ? 'test' : 'tests'}
          </span>
        )}
```

New:
```tsx
        {/* Test count on hover */}
        {!importing && !exporting && (
          <span className="text-xs text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 transition-opacity">
            {folderTestCount} {folderTestCount === 1 ? 'test' : 'tests'}
          </span>
        )}
```

- [ ] **Step 9: Update the expanded-content block — loading/retry rows and prop threading**

Old:
```tsx
      {/* Expanded content */}
      {expanded && (
        <div>
          {/* Inline subfolder creation form */}
          {creatingChild && (
            <div style={{ paddingLeft: `${(depth + 1) * 20 + 8}px` }} className="py-2 pr-3">
              <FolderForm
                projectId={projectId}
                parentId={folder.id}
                onSuccess={() => { onRefresh(); setCreatingChild(false); }}
                onCancel={() => setCreatingChild(false)}
              />
            </div>
          )}

          {/* Child folders */}
          {folder.children?.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              tcMap={tcMap}
              projectId={projectId}
              depth={depth + 1}
              selectedFolderId={selectedFolderId}
              onSelectFolder={onSelectFolder}
              onRefresh={onRefresh}
              dragState={dragState}
              dropTarget={dropTarget}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              selectedItems={selectedItems}
              onToggleSelect={onToggleSelect}
              onImportComplete={onImportComplete}
              searchQuery={searchQuery}
            />
          ))}

          {/* Test cases */}
          {visibleTests.map((tc) => (
            <TestCaseRow
              key={tc.id}
              tc={tc}
              projectId={projectId}
              depth={depth}
              onRefresh={onRefresh}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              isDragging={dragState?.items.some(i => i.type === 'tc' && i.id === tc.id) ?? false}
              isSelected={selectedItems.has(`tc-${tc.id}`)}
              onToggleSelect={onToggleSelect}
            />
          ))}

          {/* Empty state */}
          {!hasChildren && !creatingChild && (
            <div
              className="text-xs text-[var(--muted-foreground)] py-2 italic"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              Empty folder
            </div>
          )}
        </div>
      )}
```

New:
```tsx
      {/* Expanded content */}
      {expanded && (
        <div>
          {/* Inline subfolder creation form */}
          {creatingChild && (
            <div style={{ paddingLeft: `${(depth + 1) * 20 + 8}px` }} className="py-2 pr-3">
              <FolderForm
                projectId={projectId}
                parentId={folder.id}
                onSuccess={() => { onRefresh(); setCreatingChild(false); }}
                onCancel={() => setCreatingChild(false)}
              />
            </div>
          )}

          {/* Child folders */}
          {folder.children?.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              tcMap={tcMap}
              counts={counts}
              loadingFolderIds={loadingFolderIds}
              failedFolderIds={failedFolderIds}
              loadFolder={loadFolder}
              projectId={projectId}
              depth={depth + 1}
              selectedFolderId={selectedFolderId}
              onSelectFolder={onSelectFolder}
              onRefresh={onRefresh}
              onMutated={onMutated}
              dragState={dragState}
              dropTarget={dropTarget}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              selectedItems={selectedItems}
              onToggleSelect={onToggleSelect}
              onImportComplete={onImportComplete}
              isSearching={isSearching}
            />
          ))}

          {/* Lazy-load status for this folder's test cases */}
          {!isSearching && isLoading && (
            <div
              className="flex items-center gap-2 py-2 text-xs text-[var(--muted-foreground)]"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              <Spinner className="w-3 h-3" />
              Loading test cases…
            </div>
          )}

          {!isSearching && hasFailed && (
            <div
              className="flex items-center gap-2 py-2 text-xs text-[var(--destructive)]"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              Failed to load test cases.
              <button type="button" className="underline" onClick={() => loadFolder(folder.id)}>
                Retry
              </button>
            </div>
          )}

          {/* Test cases */}
          {visibleTests.map((tc) => (
            <TestCaseRow
              key={tc.id}
              tc={tc}
              projectId={projectId}
              depth={depth}
              onMutated={onMutated}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              isDragging={dragState?.items.some(i => i.type === 'tc' && i.id === tc.id) ?? false}
              isSelected={selectedItems.has(`tc-${tc.id}`)}
              onToggleSelect={onToggleSelect}
            />
          ))}

          {/* Empty state */}
          {!hasChildren && !creatingChild && (
            <div
              className="text-xs text-[var(--muted-foreground)] py-2 italic"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              Empty folder
            </div>
          )}
        </div>
      )}
```

- [ ] **Step 10: Update `ProjectTree`'s props interface and top-of-function state**

Old:
```tsx
interface ProjectTreeProps {
  folders: Folder[];
  testCases: TestCase[];
  projectId: number;
  testSuiteId?: number;
  onRefresh: () => void;
}

export default function ProjectTree({ folders, testCases, projectId, testSuiteId, onRefresh }: ProjectTreeProps) {
  const router = useRouter();
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [creatingRoot, setCreatingRoot] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<Map<string, SelectionInfo>>(new Map());
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [movingSaving, setMovingSaving] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const tcMap = new Map<number, TestCase[]>();
  for (const tc of testCases) {
    if (tc.folderId == null) continue;
    if (!tcMap.has(tc.folderId)) tcMap.set(tc.folderId, []);
    tcMap.get(tc.folderId)!.push(tc);
  }

  const selectedFolder = selectedFolderId ? findFolder(folders, selectedFolderId) : null;
  const selectedTests = selectedFolderId ? (tcMap.get(selectedFolderId) ?? []) : [];
```

New:
```tsx
interface ProjectTreeProps {
  folders: Folder[];
  counts: Record<number, number>;
  projectId: number;
  testSuiteId?: number;
  onRefresh: () => void;
}

export default function ProjectTree({ folders, counts: initialCounts, projectId, testSuiteId, onRefresh }: ProjectTreeProps) {
  const router = useRouter();
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [creatingRoot, setCreatingRoot] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<Map<string, SelectionInfo>>(new Map());
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [movingSaving, setMovingSaving] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const { counts, loadedTests, loadingFolderIds, failedFolderIds, loadFolder, refreshLoadedFolders } =
    useFolderTestCases(projectId, initialCounts);
  const { searchQuery, setSearchQuery, searchResults, searchLoading, searchTruncated } =
    useTestCaseSearch(projectId);
  const isSearching = searchQuery.trim().length > 0;

  const tcMap = useMemo(() => {
    if (isSearching && searchResults) {
      const map = new Map<number, TestCase[]>();
      for (const tc of searchResults) {
        if (tc.folderId == null) continue;
        if (!map.has(tc.folderId)) map.set(tc.folderId, []);
        map.get(tc.folderId)!.push(tc);
      }
      return map;
    }
    return loadedTests;
  }, [isSearching, searchResults, loadedTests]);

  const selectedFolder = selectedFolderId ? findFolder(folders, selectedFolderId) : null;
  const selectedTests = selectedFolderId ? (tcMap.get(selectedFolderId) ?? []) : [];
```

- [ ] **Step 11: Rewrite `handleSelectAll`**

Old:
```tsx
  const handleSelectAll = useCallback(() => {
    const visibleTcs = searchQuery
      ? testCases.filter((tc) => matchesSearch(tc, searchQuery))
      : selectedFolderId
        ? testCases.filter((tc) => tc.folderId === selectedFolderId)
        : testCases;
    setSelectedItems((prev) => {
      const next = new Map(prev);
      for (const tc of visibleTcs) {
        next.set(`tc-${tc.id}`, { type: 'tc', id: tc.id, parentFolderId: tc.folderId });
      }
      return next;
    });
  }, [testCases, searchQuery, selectedFolderId]);
```

New:
```tsx
  const handleSelectAll = useCallback(() => {
    const visibleTcs = isSearching
      ? (searchResults ?? [])
      : selectedFolderId
        ? (loadedTests.get(selectedFolderId) ?? [])
        : [...loadedTests.values()].flat();
    setSelectedItems((prev) => {
      const next = new Map(prev);
      for (const tc of visibleTcs) {
        next.set(`tc-${tc.id}`, { type: 'tc', id: tc.id, parentFolderId: tc.folderId });
      }
      return next;
    });
  }, [isSearching, searchResults, selectedFolderId, loadedTests]);
```

- [ ] **Step 12: Rewire `handleDrop`, `handleMultiMove`, and `handleBulkDelete` to invalidate instead of fully reloading**

Old:
```tsx
  const handleDrop = useCallback(async (targetFolderId: number) => {
    if (!dragState) return;
    setDragState(null);
    setDropTarget(null);
    await moveItems(dragState.items, targetFolderId);
    setSelectedItems(new Map());
    onRefresh();
  }, [dragState, moveItems, onRefresh]);

  const handleMultiMove = useCallback(async (targetFolderId: number) => {
    setMovingSaving(true);
    try {
      await moveItems([...selectedItems.values()], targetFolderId);
      setSelectedItems(new Map());
      setMovePickerOpen(false);
      onRefresh();
    } finally {
      setMovingSaving(false);
    }
  }, [selectedItems, moveItems, onRefresh]);

  const handleBulkDelete = useCallback(async () => {
    setBulkDeleting(true);
    try {
      const deleteItems = collectBulkDeleteItems([...selectedItems.values()], folders);
      for (const item of deleteItems) {
        if (item.type === 'tc') {
          await testCasesApi.delete(item.id);
        } else {
          await foldersApi.delete(projectId, item.id);
        }
      }
      setSelectedItems(new Map());
      setBulkDeleteConfirmOpen(false);
      onRefresh();
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedItems, folders, projectId, onRefresh]);
```

New:
```tsx
  const handleDrop = useCallback(async (targetFolderId: number) => {
    if (!dragState) return;
    const items = dragState.items;
    setDragState(null);
    setDropTarget(null);
    await moveItems(items, targetFolderId);
    setSelectedItems(new Map());
    const hasFolderMove = items.some((i) => i.type === 'folder');
    const tcSourceFolderIds = items
      .filter((i) => i.type === 'tc')
      .map((i) => i.parentFolderId)
      .filter((id): id is number => id != null);
    if (hasFolderMove) onRefresh();
    await refreshLoadedFolders([...tcSourceFolderIds, targetFolderId]);
  }, [dragState, moveItems, onRefresh, refreshLoadedFolders]);

  const handleMultiMove = useCallback(async (targetFolderId: number) => {
    setMovingSaving(true);
    try {
      const items = [...selectedItems.values()];
      await moveItems(items, targetFolderId);
      setSelectedItems(new Map());
      setMovePickerOpen(false);
      const hasFolderMove = items.some((i) => i.type === 'folder');
      const tcSourceFolderIds = items
        .filter((i) => i.type === 'tc')
        .map((i) => i.parentFolderId)
        .filter((id): id is number => id != null);
      if (hasFolderMove) onRefresh();
      await refreshLoadedFolders([...tcSourceFolderIds, targetFolderId]);
    } finally {
      setMovingSaving(false);
    }
  }, [selectedItems, moveItems, onRefresh, refreshLoadedFolders]);

  const handleBulkDelete = useCallback(async () => {
    setBulkDeleting(true);
    try {
      const deleteItems = collectBulkDeleteItems([...selectedItems.values()], folders);
      const hasFolderDelete = deleteItems.some((i) => i.type === 'folder');
      const tcFolderIds = deleteItems
        .filter((i) => i.type === 'tc')
        .map((i) => i.parentFolderId)
        .filter((id): id is number => id != null);
      for (const item of deleteItems) {
        if (item.type === 'tc') {
          await testCasesApi.delete(item.id);
        } else {
          await foldersApi.delete(projectId, item.id);
        }
      }
      setSelectedItems(new Map());
      setBulkDeleteConfirmOpen(false);
      if (hasFolderDelete) onRefresh();
      await refreshLoadedFolders(tcFolderIds);
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedItems, folders, projectId, onRefresh, refreshLoadedFolders]);
```

- [ ] **Step 13: Add search status text below the search input**

Old:
```tsx
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>
```

New:
```tsx
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
        {isSearching && searchLoading && (
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">Searching…</p>
        )}
        {isSearching && !searchLoading && searchTruncated && (
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">Showing first 100 matches — refine your search.</p>
        )}
      </div>
```

- [ ] **Step 14: Update the root-level `<FolderNode>` prop passing**

Old:
```tsx
      {/* Folder tree */}
      {folders.map((folder) => (
        <FolderNode
          key={folder.id}
          folder={folder}
          tcMap={tcMap}
          projectId={projectId}
          depth={0}
          selectedFolderId={selectedFolderId}
          onSelectFolder={setSelectedFolderId}
          onRefresh={onRefresh}
          dragState={dragState}
          dropTarget={dropTarget}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          selectedItems={selectedItems}
          onToggleSelect={handleToggleSelect}
          onImportComplete={setImportSummary}
          searchQuery={searchQuery}
        />
      ))}
```

New:
```tsx
      {/* Folder tree */}
      {folders.map((folder) => (
        <FolderNode
          key={folder.id}
          folder={folder}
          tcMap={tcMap}
          counts={counts}
          loadingFolderIds={loadingFolderIds}
          failedFolderIds={failedFolderIds}
          loadFolder={loadFolder}
          projectId={projectId}
          depth={0}
          selectedFolderId={selectedFolderId}
          onSelectFolder={setSelectedFolderId}
          onRefresh={onRefresh}
          onMutated={(folderIds) => { void refreshLoadedFolders(folderIds); }}
          dragState={dragState}
          dropTarget={dropTarget}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          selectedItems={selectedItems}
          onToggleSelect={handleToggleSelect}
          onImportComplete={setImportSummary}
          isSearching={isSearching}
        />
      ))}
```

- [ ] **Step 15: Point `BulkActionBar`'s refresh at the lightweight invalidation**

Old:
```tsx
      {selectedTcItems.length > 0 && (
        <BulkActionBar
          selectedIds={tcIds}
          onClear={() => setSelectedItems(new Map())}
          onSelectAll={handleSelectAll}
          onRefresh={onRefresh}
          projectId={projectId}
        />
      )}
```

New:
```tsx
      {selectedTcItems.length > 0 && (
        <BulkActionBar
          selectedIds={tcIds}
          onClear={() => setSelectedItems(new Map())}
          onSelectAll={handleSelectAll}
          onRefresh={() => { void refreshLoadedFolders(); }}
          projectId={projectId}
        />
      )}
```

- [ ] **Step 16: Remove `matchesSearch` and simplify `folderHasVisibleContent`**

Old:
```tsx
function matchesSearch(tc: TestCase, query: string): boolean {
  const q = query.toLowerCase();
  return tc.title.toLowerCase().includes(q) || (tc.refId ?? `TC-${tc.id}`).toLowerCase().includes(q);
}

function folderHasVisibleContent(folder: Folder, tcMap: Map<number, TestCase[]>, query: string): boolean {
  if (folder.name.toLowerCase().includes(query.toLowerCase())) return true;
  const tests = tcMap.get(folder.id) ?? [];
  if (tests.some((tc) => matchesSearch(tc, query))) return true;
  return (folder.children ?? []).some((child) => folderHasVisibleContent(child, tcMap, query));
}
```

New:
```tsx
function folderHasVisibleContent(folder: Folder, tcMap: Map<number, TestCase[]>): boolean {
  const tests = tcMap.get(folder.id) ?? [];
  if (tests.length > 0) return true;
  return (folder.children ?? []).some((child) => folderHasVisibleContent(child, tcMap));
}
```

Note: this drops the old behavior where an *empty* folder whose own name matched the search
text (e.g. searching "login" surfacing an empty "Login" folder with nothing inside) would
still show up. Server-side search is fundamentally test-case-centric (the backend's `q` filter
already ORs in `folder.name LIKE :q` as one of several match fields, but only returns rows for
folders that actually contain a matching test case). This is an accepted, minor behavior change
from moving search server-side, not a regression to fix.

- [ ] **Step 17: Run the test to verify it passes**

Run: `npm --prefix frontend run test -- src/components/test-cases/ProjectTree.test.tsx`
Expected: PASS (18 tests)

- [ ] **Step 18: Run the full frontend test suite to check nothing else broke**

Run: `npm --prefix frontend run test`
Expected: All test files pass except `src/app/projects/[projectId]/test-cases/page.tsx` consumers, if any reference the old `ProjectTree` prop shape (there are none — verified in Task 6 below).

- [ ] **Step 19: Commit**

```bash
git add frontend/src/components/test-cases/ProjectTree.tsx frontend/src/components/test-cases/ProjectTree.test.tsx
git commit -m "$(cat <<'EOF'
Lazy-load test cases per folder in the project tree

Replaces the single "fetch all test cases" load with per-folder lazy
loading on first expand, server-side search (so matches in collapsed
folders still surface), and targeted refresh-after-mutation instead of
a full-page reload. Fixes the tree only showing 1000 of a project's
test cases and the slow initial load.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: `test-cases/page.tsx` — wire counts instead of the full test-case fetch

**Files:**
- Modify: `frontend/src/app/projects/[projectId]/test-cases/page.tsx`

**Interfaces:**
- Consumes: `foldersApi.getTestCaseCounts` (Task 2), `<ProjectTree folders counts projectId testSuiteId onRefresh>` (Task 5)

- [ ] **Step 1: Replace the file contents**

Overwrite `frontend/src/app/projects/[projectId]/test-cases/page.tsx` with:

```tsx
'use client';

import { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { foldersApi } from '@/lib/api/folders';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useAppStore } from '@/store';
import type { Folder } from '@/types';
import ProjectTree from '@/components/test-cases/ProjectTree';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

export default function TestCasesPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const { selectedTestSuiteIds } = useAppStore();

  const [folders, setFolders] = useState<Folder[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    // Determine selected suite
    let suiteId: number | undefined = selectedTestSuiteIds[projectId];
    if (!suiteId) {
      const suitesRes = await testSuitesApi.list(projectId);
      const defaultSuite = suitesRes.data.find((s) => s.isDefault);
      suiteId = defaultSuite?.id;
    }
    Promise.all([
      foldersApi.getTree(projectId, suiteId),
      foldersApi.getTestCaseCounts(projectId),
    ]).then(([foldersRes, countsRes]) => {
      setFolders(foldersRes.data);
      setCounts(countsRes.data);
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
  }, [projectId, selectedTestSuiteIds]);

  const suiteId = selectedTestSuiteIds[projectId];
  const totalTestCases = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">Test Cases</h1>
          {!loading && (
            <p className="text-sm text-[var(--muted-foreground)]">
              {totalTestCases} test case{totalTestCases !== 1 ? 's' : ''} across{' '}
              {folders.length} folder{folders.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}/cucumber-import`}>
            <Button size="sm" variant="secondary">Import from Cucumber Studio</Button>
          </Link>
          <Link href={`/projects/${projectId}/test-cases/new`}>
            <Button size="sm" variant="cta">
              <Plus className="size-3.5" />
              New Test Case
            </Button>
          </Link>
        </div>
      </div>

      <div className="bg-[var(--card)] rounded-lg border border-[var(--border)] p-3 min-h-48">
        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (
          <ProjectTree folders={folders} counts={counts} projectId={projectId} testSuiteId={suiteId} onRefresh={load} />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck the frontend**

Run: `npm --prefix frontend run typecheck`
Expected: No type errors referencing `ProjectTree`, `test-cases/page.tsx`, or the two new hooks.

- [ ] **Step 3: Run the full frontend test suite**

Run: `npm --prefix frontend run test`
Expected: All test files pass.

- [ ] **Step 4: Manual smoke check**

Start the dev server (`npm --prefix frontend run dev`), open a project's Test Cases page, and confirm:
- The page loads quickly (no multi-second wait for a large project).
- Expanding a folder shows a brief loading spinner then its test cases.
- The header's total test case count matches the project's real total (not capped at 1000).
- Typing in the search box surfaces matches even in folders you haven't expanded yet.

- [ ] **Step 5: Commit**

```bash
git add "frontend/src/app/projects/[projectId]/test-cases/page.tsx"
git commit -m "$(cat <<'EOF'
Wire test-cases page to per-folder counts instead of a full fetch

Drops the testCasesApi.listByProject(limit: 1000) call — the page now
only fetches the folder tree and lightweight counts; ProjectTree lazy
loads each folder's test cases itself.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Self-Review

- **Spec coverage:** Backend counts endpoint (Task 1), `foldersApi.getTestCaseCounts` (Task 2), lazy per-folder loading (Task 3, 5), server-side search with 100-result cap and truncation notice (Task 4, 5), select-all scoped to loaded folders (Task 5 Step 11), refresh-after-mutation invalidating counts + loaded folders + move src/dst (Task 5 Step 12), page wiring (Task 6) — every section of the approved spec has a task.
- **Placeholder scan:** No TBD/TODO markers; every step has complete, copy-pasteable code and exact old/new blocks for edits.
- **Type consistency:** `onMutated: (folderIds: number[]) => void` is consistent across `TestCaseRow`, `FolderNode`, and its call sites in `ProjectTree`. `loadFolder: (folderId: number) => void` in `FolderNode`'s props matches the hook's `Promise<void>`-returning implementation (a `Promise<void>` is assignable where `void` is expected). `counts`, `loadingFolderIds`, `failedFolderIds` types match between the hook and every consumer.
- **Scope:** Confirmed out of scope — `folders/[folderId]/page.tsx` (`limit: 500`) and `test-runs/new/page.tsx` (`limit: 1000`) are untouched by this plan.
