'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';
import TestCaseForm from '@/components/test-cases/TestCaseForm';
import Spinner from '@/components/ui/spinner';

export default function EditTestCasePage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const testCaseId = Number(params.testCaseId);
  const [testCase, setTestCase] = useState<TestCase | null>(null);

  useEffect(() => {
    testCasesApi.get(testCaseId).then((r) => setTestCase(r.data));
  }, [testCaseId]);

  if (!testCase) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Edit Test Case</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 truncate">{testCase.title}</p>
      </div>
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-6">
        <TestCaseForm projectId={projectId} testCase={testCase} />
      </div>
    </div>
  );
}
