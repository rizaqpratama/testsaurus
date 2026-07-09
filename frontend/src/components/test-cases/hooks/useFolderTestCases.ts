import { useCallback, useState } from 'react';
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
  // initialCounts is only consumed as the seed value for the initial render.
  // Subsequent updates flow through refreshCounts()/refreshLoadedFolders(), not
  // through this argument. Resyncing on every changed reference (via a
  // useEffect keyed on `initialCounts`) causes an infinite render loop whenever
  // the caller recomputes the counts object on each render (e.g. an inline
  // literal), since state updates trigger re-renders that produce a new
  // reference, which retriggers the effect indefinitely.
  const [counts, setCounts] = useState<Record<number, number>>(initialCounts);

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
