import GherkinIssuesReviewList from '@/components/review/GherkinIssuesReviewList';

export default async function InvalidGherkinReviewPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <GherkinIssuesReviewList key={projectId} projectId={Number(projectId)} />;
}
