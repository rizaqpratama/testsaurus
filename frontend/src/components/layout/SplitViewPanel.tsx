'use client';

import { useEffect, useId, useState } from 'react';
import { X } from 'lucide-react';
import { testCasesApi } from '@/lib/api/test-cases';
import { ApiError } from '@/lib/api/client';
import type { TestCase } from '@/types';
import TestCaseDetail from '@/components/test-cases/TestCaseDetail';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

interface SplitViewPanelProps {
  testCaseId: number;
  projectId?: number | null;
  refreshVersion?: number;
  width: number;
  onClose: () => void;
}

function SplitViewContent({ testCaseId, projectId }: Pick<SplitViewPanelProps, 'testCaseId' | 'projectId'>) {
  const [testCase, setTestCase] = useState<TestCase | null>(null);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setTestCase(null);
    setError(null);
    testCasesApi.get(testCaseId).then(({ data }) => {
      if (!active) return;
      if (projectId != null && data.projectId !== projectId) {
        setError({ title: 'Case unavailable', message: 'This test case is no longer available in this project.' });
        return;
      }
      setTestCase(data);
    }).catch((err: unknown) => {
      if (!active) return;
      const unavailable = err instanceof ApiError && (err.status === 403 || err.status === 404);
      setError({
        title: unavailable ? 'Case unavailable' : 'Could not load test case',
        message: unavailable ? 'The test case may have been deleted, or you may no longer have access.'
          : err instanceof Error ? err.message : 'Please try loading this test case again.',
      });
    });
    return () => { active = false; };
  }, [testCaseId, projectId, retry]);

  if (error) return <Alert variant="destructive">
    <AlertTitle>{error.title}</AlertTitle>
    <AlertDescription>{error.message}</AlertDescription>
    <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Retry</Button>
  </Alert>;

  if (!testCase) return <div role="status" className="flex items-center justify-center gap-2 py-12">
    <Spinner /> Loading test case…
  </div>;

  return <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)] p-4">
    <TestCaseDetail testCase={testCase} projectId={testCase.projectId} inSplitView />
  </div>;
}

export default function SplitViewPanel({ testCaseId, projectId, refreshVersion = 0, width, onClose }: SplitViewPanelProps) {
  const titleId = useId();
  return (
    <aside aria-labelledby={titleId} className="flex min-h-0 shrink-0 flex-col overflow-hidden border-l border-[var(--border)] bg-[var(--background)]" style={{ width }}>
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
        <h2 id={titleId} className="text-xs font-semibold text-[var(--muted-foreground)]">Split View</h2>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close split view" title="Close split view" data-split-view-close>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <SplitViewContent key={`${testCaseId}:${projectId ?? ''}:${refreshVersion}`} testCaseId={testCaseId} projectId={projectId} />
      </div>
    </aside>
  );
}
