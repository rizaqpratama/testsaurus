import { redirect } from 'next/navigation';

export default async function ReviewAnomalyIndex({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  redirect(`/projects/${projectId}/review-anomaly/stale`);
}
