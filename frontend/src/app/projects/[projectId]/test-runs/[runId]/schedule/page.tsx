import { redirect } from 'next/navigation';

export default async function TestRunScheduleRedirect({
  params,
}: {
  params: Promise<{ projectId: string; runId: string }>;
}) {
  const { projectId, runId } = await params;
  redirect(`/projects/${projectId}/test-runs/${runId}/settings`);
}
