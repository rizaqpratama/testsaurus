import ReviewCaseList from '@/components/review/ReviewCaseList';
import RunInvalidGherkinPanel from '@/components/review/RunInvalidGherkinPanel';

export default async function TestRunReviewPage({ params }: { params: Promise<{ projectId: string; runId: string }> }) {
  const { projectId, runId } = await params;
  return <main className="mx-auto max-w-6xl px-6 py-8"><ReviewCaseList key={`${projectId}:${runId}`} projectId={Number(projectId)} runId={Number(runId)} /><RunInvalidGherkinPanel key={`invalid:${projectId}:${runId}`} projectId={Number(projectId)} runId={Number(runId)} /></main>;
}
