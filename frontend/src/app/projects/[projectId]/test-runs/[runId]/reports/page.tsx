import TestRunReportsPage from '@/components/test-runs/TestRunReportsPage';

export default async function Page({ params }: { params: Promise<{ projectId: string; runId: string }> }) {
  const { projectId, runId } = await params;
  return <TestRunReportsPage projectId={Number(projectId)} runId={Number(runId)} />;
}
