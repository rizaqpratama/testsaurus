import { useCallback, useEffect, useRef, useState } from 'react';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCaseSort } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import type { TestCase } from '@/types';

export const FOLDER_LOAD_LIMIT = 1000;

async function fetchAllCasesInFolder(folderId: number, sort?: TestCaseSort): Promise<TestCase[]> {
  const all: TestCase[] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const response = await testCasesApi.listByFolder(folderId, {
      page,
      limit: FOLDER_LOAD_LIMIT,
      ...sort,
    });
    all.push(...response.data);
    pageCount = response.meta?.pages ?? 1;
    page += 1;
  } while (page <= pageCount);
  return all;
}

export interface UseFolderTestCasesResult {
  counts: Record<number, number>;
  loadedTests: Map<number, TestCase[]>;
  loadingFolderIds: Set<number>;
  failedFolderIds: Set<number>;
  loadFolder: (folderId: number) => Promise<void>;
  /**
   * Loads several folders at once and hands back the merged map.
   *
   * `loadFolder` only writes to state, so a caller that awaits it still can't
   * see the result until the next render. Selection needs the test cases
   * *now* — to build the selection set — hence the return value.
   */
  loadFolders: (folderIds: number[]) => Promise<Map<number, TestCase[]>>;
  refreshLoadedFolders: (extraFolderIds?: number[]) => Promise<void>;
}

export function useFolderTestCases(
  projectId: number,
  initialCounts: Record<number, number>,
  /** Backend-side ordering for every folder fetch. */
  sort?: TestCaseSort,
): UseFolderTestCasesResult {
  const [counts, setCounts] = useState<Record<number, number>>(initialCounts);
  // Compare by content, not by reference: some callers (e.g. ProjectTree after
  // folder delete/create/import) recompute the counts object on every render.
  // Keying the effect on the object reference itself would make it "change"
  // every render, causing setCounts to fire every render, causing another
  // render, forever (verified: caused an infinite loop / heap OOM). Keying on
  // a stringified snapshot means the effect (and setCounts) only actually run
  // when the real key/value content differs.
  const initialCountsKey = JSON.stringify(initialCounts);
  useEffect(() => {
    setCounts(initialCounts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCountsKey]);

  const [loadedTests, setLoadedTests] = useState<Map<number, TestCase[]>>(new Map());
  const [loadingFolderIds, setLoadingFolderIds] = useState<Set<number>>(new Set());
  const [failedFolderIds, setFailedFolderIds] = useState<Set<number>>(new Set());

  // Read through a ref so a sort change doesn't re-bind every loader callback;
  // the consumer triggers the refetch itself (see the effect in ProjectTree).
  const sortRef = useRef(sort);
  sortRef.current = sort;

  const loadFolder = useCallback((folderId: number): Promise<void> => {
    setLoadingFolderIds((prev) => new Set(prev).add(folderId));
    setFailedFolderIds((prev) => {
      if (!prev.has(folderId)) return prev;
      const next = new Set(prev);
      next.delete(folderId);
      return next;
    });
    return fetchAllCasesInFolder(folderId, sortRef.current)
      .then((tests) => {
        setLoadedTests((prev) => new Map(prev).set(folderId, tests));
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

  // Read through a ref so loadFolders doesn't change identity on every fetch —
  // it is called from selection handlers that would otherwise re-bind constantly.
  const loadedTestsRef = useRef(loadedTests);
  loadedTestsRef.current = loadedTests;

  const loadFolders = useCallback(
    async (folderIds: number[]): Promise<Map<number, TestCase[]>> => {
      const known = loadedTestsRef.current;
      const missing = folderIds.filter((id) => !known.has(id));
      if (missing.length === 0) return known;

      setLoadingFolderIds((prev) => {
        const next = new Set(prev);
        for (const id of missing) next.add(id);
        return next;
      });
      setFailedFolderIds((prev) => {
        const next = new Set(prev);
        for (const id of missing) next.delete(id);
        return next;
      });

      // Settled, not all: one unreachable folder must not sink the whole selection.
      const fetched = await Promise.all(
        missing.map((id) =>
          fetchAllCasesInFolder(id, sortRef.current)
            .then((tests) => ({ id, tests }))
            .catch(() => ({ id, tests: null })),
        ),
      );

      const merged = new Map(loadedTestsRef.current);
      const failed: number[] = [];
      for (const { id, tests } of fetched) {
        if (tests) merged.set(id, tests);
        else failed.push(id);
      }

      loadedTestsRef.current = merged;
      setLoadedTests(merged);
      if (failed.length) {
        setFailedFolderIds((prev) => {
          const next = new Set(prev);
          for (const id of failed) next.add(id);
          return next;
        });
      }
      setLoadingFolderIds((prev) => {
        const next = new Set(prev);
        for (const id of missing) next.delete(id);
        return next;
      });

      return merged;
    },
    [],
  );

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

  return { counts, loadedTests, loadingFolderIds, failedFolderIds, loadFolder, loadFolders, refreshLoadedFolders };
}
