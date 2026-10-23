import { Suspense } from 'react';
import TestRunReportsPage from '@/components/test-runs/report-explorer/TestRunReportsPage';

export default async function TestRunReportsRoute({
  params,
}: {
  params: Promise<{ projectId: string; runId: string }>;
}) {
  const { projectId: projectParam, runId: runParam } = await params;
  const projectId = Number(projectParam);
  const runId = Number(runParam);

  if (!Number.isSafeInteger(projectId) || projectId < 1 || !Number.isSafeInteger(runId) || runId < 1) {
    return <main className="mx-auto max-w-6xl px-6 py-8"><p className="text-sm text-[var(--destructive)]">Invalid project or test run.</p></main>;
  }

  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl px-6 py-8"><p className="text-sm text-[var(--muted-foreground)]">Loading report explorer…</p></main>}>
      <TestRunReportsPage projectId={projectId} runId={runId} />
    </Suspense>
  );
}
