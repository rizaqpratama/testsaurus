import { Suspense } from 'react';
import TestRunJobSettings from '@/components/test-runs/TestRunJobSettings';

export default async function TestRunJobSettingsPage({ params }: { params: Promise<{ projectId: string; runId: string; jobId: string }> }) {
  const { projectId, runId, jobId } = await params;
  // Route params retain URL encoding. Decode only the path segment: legacy
  // IDs can themselves contain encoded names (for example Job%201).
  let decodedJobId = jobId;
  try { decodedJobId = decodeURIComponent(jobId); } catch { /* Invalid links use the job-unavailable state. */ }
  return <Suspense><TestRunJobSettings projectId={Number(projectId)} runId={Number(runId)} jobId={decodedJobId} /></Suspense>;
}
