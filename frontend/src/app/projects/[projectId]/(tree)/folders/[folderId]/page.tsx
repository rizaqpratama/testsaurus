'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCaseSort } from '@/lib/api/test-cases';
import { DEFAULT_TEST_CASE_SORT } from '@/components/test-cases/TestCaseSortControl';
import { rollUpFolderCounts } from '@/lib/folder-counts';
import type { Folder, TestCase } from '@/types';
import FolderDetail from '@/components/folders/FolderDetail';
import FolderBreadcrumb from '@/components/ui/FolderBreadcrumb';
import Spinner from '@/components/ui/Spinner';
import { useAppStore } from '@/store';

export default function FolderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = Number(params.projectId);
  const folderId = Number(params.folderId);
  const foldersVersion = useAppStore((s) => s.foldersVersion);

  const [folder, setFolder] = useState<Folder | null>(null);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [totalCounts, setTotalCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  // Per visit by design — resets on navigation, no store involvement.
  const [sort, setSort] = useState<TestCaseSort>(DEFAULT_TEST_CASE_SORT);
  // A refresh of the folder already on screen must not swap in the spinner.
  // That unmounts FolderDetail and drops a bulk selection mid-edit.
  const loadedFolderKey = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const key = `${projectId}:${folderId}`;
    if (loadedFolderKey.current !== key) setLoading(true);
    Promise.all([
      foldersApi.get(projectId, folderId),
      testCasesApi.listByFolder(folderId, { limit: 500, ...sort }),
      // `foldersApi.get` only loads one level of children, so rolling counts up
      // this folder's whole subtree needs the tree. It is server-cached for ten
      // minutes and the sidebar is fetching it anyway.
      // Neither request may sink the page — the counts are a garnish.
      foldersApi.getTree(projectId).catch(() => null),
      foldersApi.getTestCaseCounts(projectId).catch(() => null),
    ]).then(([folderRes, tcRes, treeRes, countsRes]) => {
      if (cancelled) return;
      setFolder(folderRes.data);
      setTestCases(tcRes.data);
      setTotalCounts(
        treeRes && countsRes ? rollUpFolderCounts(treeRes.data, countsRes.data) : {},
      );
      loadedFolderKey.current = key;
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId, folderId, foldersVersion, sort]);

  const handleReorder = async (orderedCases: TestCase[]) => {
    // Optimistic — the row lands where it was dropped immediately; a failed
    // write falls back to the server's order rather than lying about it.
    const previous = testCases;
    setTestCases(orderedCases);
    try {
      await testCasesApi.reorderFolder(folderId, orderedCases.map((tc) => tc.id));
    } catch {
      setTestCases(previous);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner />
      </div>
    );
  }

  if (!folder) return null;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <FolderBreadcrumb
        projectId={projectId}
        folderId={folder.parentId ?? null}
        currentLabel={folder.name}
      />

      <div className="bg-[var(--surface-400)] rounded-lg border border-[var(--border)] p-6">
        <FolderDetail
          folder={folder}
          testCases={testCases}
          projectId={projectId}
          totalCounts={totalCounts}
          sort={sort}
          onSortChange={setSort}
          onReorder={handleReorder}
          onFolderUpdated={setFolder}
          onFolderDeleted={(deletedFolder) => {
            if (deletedFolder.parent?.id) {
              router.push(`/projects/${projectId}/folders/${deletedFolder.parent.id}`);
              return;
            }
            router.push(`/projects/${projectId}/test-cases`);
          }}
        />
      </div>
    </div>
  );
}
