'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { TestRun } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import Spinner from '@/components/ui/Spinner';
import TestRunDetail from '@/components/test-runs/TestRunDetail';
import AutomatedRepairLab from '@/components/test-runs/AutomatedRepairLab';

export default function TestRunDetailPageContent() {
  const { projectId, runId } = useParams<{ projectId: string; runId: string }>();
  const searchParams = useSearchParams();
  const pid = Number(projectId);
  const rid = Number(runId);

  const [run, setRun] = useState<TestRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    testRunsApi
      .get(rid)
      .then((res) => setRun(res.data))
      .catch(() => setError('Test run not found.'))
      .finally(() => setLoading(false));
  }, [rid]);

  if (loading) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  if (error || !run) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-8">
        <p className="text-sm text-[var(--destructive)]">{error ?? 'Not found.'}</p>
        <Link href={`/projects/${pid}/test-runs`} className="text-sm text-[var(--accent)] hover:underline mt-2 inline-block">
          ← Back to test runs
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <Link
        href={`/projects/${pid}/test-runs`}
        className="inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] mb-6"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        Test Runs
      </Link>
      {searchParams.get('view') === 'repair-lab' && run.executionMode === 'automated' ? (
        <AutomatedRepairLab run={run} />
      ) : (
        <TestRunDetail run={run} />
      )}
    </div>
  );
}
