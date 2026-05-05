'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { testCasesApi } from '@/lib/api/test-cases';
import type { TestCase } from '@/types';
import TestCaseForm from '@/components/test-cases/TestCaseForm';
import Spinner from '@/components/ui/Spinner';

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
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-[var(--foreground)]">Edit Test Case</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1 truncate">{testCase.title}</p>
      </div>
      <div className="bg-[var(--card)] rounded-xl border border-[var(--border)] p-6">
        <TestCaseForm projectId={projectId} testCase={testCase} />
      </div>
    </div>
  );
}
