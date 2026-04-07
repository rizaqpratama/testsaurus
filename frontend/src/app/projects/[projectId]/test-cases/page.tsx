'use client';

import { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import type { Folder, TestCase } from '@/types';
import ProjectTree from '@/components/test-cases/ProjectTree';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

export default function TestCasesPage() {
  const params = useParams();
  const projectId = Number(params.projectId);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.all([
      foldersApi.getTree(projectId),
      testCasesApi.listByProject(projectId, { limit: 1000 }),
    ]).then(([foldersRes, tcRes]) => {
      setFolders(foldersRes.data);
      setTestCases(tcRes.data);
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
  }, [projectId]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Test Cases</h1>
          {!loading && (
            <p className="text-sm text-gray-400 dark:text-gray-500">
              {testCases.length} test case{testCases.length !== 1 ? 's' : ''} across{' '}
              {folders.length} folder{folders.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}/cucumber-import`}>
            <Button size="sm" variant="secondary">Import from Cucumber Studio</Button>
          </Link>
          <Link href={`/projects/${projectId}/test-cases/new`}>
            <Button size="sm">
              <Plus className="size-3.5" />
              New Test Case
            </Button>
          </Link>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-3 min-h-48">
        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : (
          <ProjectTree folders={folders} testCases={testCases} projectId={projectId} onRefresh={load} />
        )}
      </div>
    </div>
  );
}
