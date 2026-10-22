import ReviewCaseList from '@/components/review/ReviewCaseList';

export default async function MultipleMeasuredRunsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ReviewCaseList key={projectId} projectId={Number(projectId)} queue="multiple-measured-runs" />;
}
