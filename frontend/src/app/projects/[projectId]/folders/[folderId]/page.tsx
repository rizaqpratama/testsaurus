'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import type { Folder, TestCase } from '@/types';
import FolderDetail from '@/components/folders/FolderDetail';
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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      foldersApi.get(projectId, folderId),
      testCasesApi.listByFolder(folderId, { limit: 500 }),
    ]).then(([folderRes, tcRes]) => {
      setFolder(folderRes.data);
      setTestCases(tcRes.data);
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
    <div className="p-6 max-w-6xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-4 text-sm text-[var(--muted-foreground)]">
        <button
          onClick={() => router.push(`/projects/${projectId}/test-cases`)}
          className="hover:text-[var(--foreground)]"
        >
          ← Test Cases
        </button>
        <span>/</span>
        <span className="text-[var(--foreground)] truncate">{folder.name}</span>
      </div>

      <div className="bg-[var(--surface-400)] rounded-lg border border-[var(--border)] p-6">
        <FolderDetail
          folder={folder}
          testCases={testCases}
          projectId={projectId}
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
