import ReviewAnomalyPage from '@/components/review/ReviewAnomalyPage';

export default async function ReviewAnomalyLayout({ params, children }: { params: Promise<{ projectId: string }>; children: React.ReactNode }) {
  const { projectId } = await params;
  return <ReviewAnomalyPage projectId={Number(projectId)}>{children}</ReviewAnomalyPage>;
}
