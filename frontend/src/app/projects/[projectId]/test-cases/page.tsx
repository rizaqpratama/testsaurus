'use client';

import { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useAppStore } from '@/store';
import type { Folder, TestCase } from '@/types';
import ProjectTree from '@/components/test-cases/ProjectTree';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

export default function TestCasesPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const { selectedTestSuiteIds } = useAppStore();

  const [folders, setFolders] = useState<Folder[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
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
      testCasesApi.listByProject(projectId, { limit: 1000 }),
    ]).then(([foldersRes, tcRes]) => {
      setFolders(foldersRes.data);
      setTestCases(tcRes.data);
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
  }, [projectId, selectedTestSuiteIds]);

  const suiteId = selectedTestSuiteIds[projectId];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">Test Cases</h1>
          {!loading && (
            <p className="text-sm text-[var(--muted-foreground)]">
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
          <ProjectTree folders={folders} testCases={testCases} projectId={projectId} testSuiteId={suiteId} onRefresh={load} />
        )}
      </div>
    </div>
  );
}
