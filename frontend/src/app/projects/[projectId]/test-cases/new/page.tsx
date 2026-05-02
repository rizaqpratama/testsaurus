'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import TestCaseForm from '@/components/test-cases/TestCaseForm';
import Spinner from '@/components/ui/Spinner';

function NewTestCaseContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const projectId = Number(params.projectId);
  const initialFolderId = searchParams.get('folderId')
    ? Number(searchParams.get('folderId'))
    : undefined;

  return (
    <div className="bg-[var(--card)] rounded-xl border border-[var(--border)] p-6">
      <TestCaseForm projectId={projectId} initialFolderId={initialFolderId} />
    </div>
  );
}

export default function NewTestCasePage() {
  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-[var(--foreground)]">New Test Case</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">Write your test case in Gherkin syntax</p>
      </div>
      <Suspense fallback={<div className="flex justify-center py-12"><Spinner /></div>}>
        <NewTestCaseContent />
      </Suspense>
    </div>
  );
}
