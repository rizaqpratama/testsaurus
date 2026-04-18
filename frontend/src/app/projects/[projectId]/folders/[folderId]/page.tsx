'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import type { Folder, TestCase } from '@/types';
import FolderDetail from '@/components/folders/FolderDetail';
import Spinner from '@/components/ui/Spinner';
import { useAppStore } from '@/store';

function flattenFolderTree(nodes: Folder[]): Map<number, { id: number; name: string; parentId: number | null }> {
  const map = new Map<number, { id: number; name: string; parentId: number | null }>();
  function walk(items: Folder[]) {
    for (const n of items) {
      map.set(n.id, { id: n.id, name: n.name, parentId: n.parentId });
      if (n.children?.length) walk(n.children);
    }
  }
  walk(nodes);
  return map;
}

function buildAncestors(
  folderId: number,
  map: Map<number, { id: number; name: string; parentId: number | null }>,
): Array<{ id: number; name: string }> {
  const ancestors: Array<{ id: number; name: string }> = [];
  let current = map.get(folderId);
  while (current?.parentId) {
    const parent = map.get(current.parentId);
    if (!parent) break;
    ancestors.unshift(parent);
    current = parent;
  }
  return ancestors;
}

export default function FolderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = Number(params.projectId);
  const folderId = Number(params.folderId);

  const [folder, setFolder] = useState<Folder | null>(null);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [ancestors, setAncestors] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const foldersVersion = useAppStore((s) => s.foldersVersion);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      foldersApi.get(projectId, folderId),
      testCasesApi.listByFolder(folderId, { limit: 500 }),
      foldersApi.getTree(projectId),
    ]).then(([folderRes, tcRes, treeRes]) => {
      setFolder(folderRes.data);
      setTestCases(tcRes.data);
      const map = flattenFolderTree(treeRes.data);
      setAncestors(buildAncestors(folderId, map));
      setLoading(false);
    });
  }, [projectId, folderId, foldersVersion]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner />
      </div>
    );
  }

  if (!folder) return null;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-4 text-sm text-gray-500 dark:text-gray-400 flex-wrap">
        <button
          onClick={() => router.push(`/projects/${projectId}/test-cases`)}
          className="hover:text-gray-700 dark:hover:text-gray-200 shrink-0"
        >
          ← Test Cases
        </button>
        {ancestors.map((ancestor) => (
          <span key={ancestor.id} className="contents">
            <span>/</span>
            <Link
              href={`/projects/${projectId}/folders/${ancestor.id}`}
              className="hover:text-gray-700 dark:hover:text-gray-200 truncate"
            >
              {ancestor.name}
            </Link>
          </span>
        ))}
        <span>/</span>
        <span className="text-gray-900 dark:text-gray-100 truncate">{folder.name}</span>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <FolderDetail
          folder={folder}
          testCases={testCases}
          projectId={projectId}
          onFolderUpdated={setFolder}
        />
      </div>
    </div>
  );
}
