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
