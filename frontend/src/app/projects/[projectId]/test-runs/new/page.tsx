'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { Folder, TestCase, TestSuite } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import { testSuitesApi } from '@/lib/api/test-suites';
import Spinner from '@/components/ui/Spinner';
import TestRunForm from '@/components/test-runs/TestRunForm';

export default function NewTestRunPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testSuites, setTestSuites] = useState<TestSuite[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      foldersApi.getTree(pid),
      testCasesApi.listByProject(pid, { limit: 1000 }),
      testSuitesApi.list(pid),
    ]).then(([foldersRes, tcRes, suitesRes]) => {
      // Flatten the folder tree into a flat list for the selector
      const flat: Folder[] = [];
      const flatten = (nodes: Folder[]) => {
        nodes.forEach((n) => {
          flat.push(n);
          if (n.children?.length) flatten(n.children);
        });
      };
      flatten(foldersRes.data);
      setFolders(flat);
      setTestCases(tcRes.data.filter((tc) => !tc.isEmbedded));
      setTestSuites(suitesRes.data);
    }).finally(() => setLoading(false));
  }, [pid]);

  if (loading) {
    return (
      <div className="flex justify-center py-16"><Spinner /></div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-[var(--foreground)]">New Test Run</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
          Configure the run, connect automation when needed, and choose its test-case scope.
        </p>
      </div>
      <TestRunForm projectId={pid} folders={folders} testCases={testCases} testSuites={testSuites} />
    </div>
  );
}
