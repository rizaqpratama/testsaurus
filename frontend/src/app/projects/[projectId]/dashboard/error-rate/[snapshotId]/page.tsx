import { notFound } from 'next/navigation';
import ErrorRateDetails from '@/components/projects/dashboard/metrics/ErrorRateDetails';

function positiveInteger(value: string | string[] | undefined, maximum = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= maximum ? number : undefined;
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ projectId: string; snapshotId: string }>;
  searchParams: Promise<{ run?: string | string[]; page?: string | string[] }>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const projectId = positiveInteger(route.projectId);
  const snapshotId = positiveInteger(route.snapshotId);
  if (!projectId || !snapshotId) notFound();
  return <ErrorRateDetails key={`${projectId}:${snapshotId}`} projectId={projectId} snapshotId={snapshotId} runId={positiveInteger(query.run)} page={positiveInteger(query.page, 100000) ?? 1} />;
}
