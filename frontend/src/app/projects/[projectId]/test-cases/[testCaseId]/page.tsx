'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';
import TestCaseDetail from '@/components/test-cases/TestCaseDetail';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Spinner from '@/components/ui/spinner';
import Button from '@/components/ui/button';

export default function TestCaseViewPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = Number(params.projectId);
  const testCaseId = Number(params.testCaseId);
  const [testCase, setTestCase] = useState<TestCase | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    testCasesApi.get(testCaseId).then((r) => setTestCase(r.data));
  }, [testCaseId]);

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
