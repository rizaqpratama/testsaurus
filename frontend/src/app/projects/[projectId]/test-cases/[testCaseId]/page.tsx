'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';
import TestCaseDetail from '@/components/test-cases/TestCaseDetail';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import { useAppStore } from '@/store';

export default function TestCaseViewPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = Number(params.projectId);
  const testCaseId = Number(params.testCaseId);
  const [testCase, setTestCase] = useState<TestCase | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { openTab, openSplitView } = useAppStore();

  useEffect(() => {
    testCasesApi.get(testCaseId).then((r) => setTestCase(r.data));
  }, [testCaseId]);

  useEffect(() => {
    if (testCase) {
      openTab({
        title: testCase.refId ?? `TC-${testCase.id}`,
        path: `/projects/${projectId}/test-cases/${testCase.id}`,
        projectId,
        type: 'test-case',
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testCase?.id]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await testCasesApi.delete(testCaseId);
      router.push(`/projects/${projectId}/test-cases`);
      router.refresh();
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  if (!testCase) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 mb-4 text-sm text-gray-500 dark:text-gray-400">
        <button onClick={() => router.push(`/projects/${projectId}/test-cases`)} className="hover:text-gray-700 dark:hover:text-gray-200">
          ← Test Cases
        </button>
        <span>/</span>
        <span className="text-gray-900 dark:text-gray-100 truncate">{testCase.title}</span>
        <button
          onClick={() => openSplitView(testCase.id)}
          title="Open in split view"
          className="ml-auto p-1.5 text-gray-400 hover:text-indigo-500 rounded transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M9 3H5a2 2 0 00-2 2v14a2 2 0 002 2h4M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M9 3v18M15 3v18" />
          </svg>
        </button>
      </div>
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <TestCaseDetail testCase={testCase} projectId={projectId} />
        <div className="flex justify-end mt-6 pt-4 border-t border-gray-100 dark:border-gray-800">
          <Button variant="destructive" size="sm" onClick={() => setConfirmOpen(true)}>Delete</Button>
        </div>
        <ConfirmDialog
          open={confirmOpen}
          title="Delete test case?"
          description={testCase ? `"${testCase.title}" will be permanently deleted.` : undefined}
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      </div>
    </div>
  );
}
