import ReviewCaseList from '@/components/review/ReviewCaseList';

export default async function StaleReviewPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ReviewCaseList key={projectId} projectId={Number(projectId)} queue="stale" />;
}
