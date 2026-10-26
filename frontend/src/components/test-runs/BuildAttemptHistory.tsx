'use client';

import { useState } from 'react';
import type { TestRunExecution } from '@/types';
import Button from '@/components/ui/Button';
import { Separator } from '@/components/ui/Separator';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { testRunsApi } from '@/lib/api/test-runs';

export function BuildAttemptHistory({ runId, execution, onFinish }: {
  runId: number;
  execution: TestRunExecution;
  onFinish?: () => Promise<void>;
}) {
  const [evidence, setEvidence] = useState<Record<string, Array<{ id: number; name: string; url: string }>>>({});
  const [finishing, setFinishing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function openReport(attemptId: string, kind: 'allure' | 'junit') {
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const { data } = await testRunsApi.attemptReportLinks(runId, execution.id, attemptId);
      if (!data) throw new Error('Cumulative report generation is pending.');
      if (tab) tab.location.href = data[kind];
    } catch (failure) {
      tab?.close();
      setError(failure instanceof Error ? failure.message : 'Could not open report');
    }
  }
  return <section aria-label="Build attempt history" className="flex flex-col gap-3">
    <h2 className="text-sm font-semibold">Attempt history</h2>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {execution.attempts?.map((attempt) => <details key={attempt.id}>
      <summary className="cursor-pointer text-sm">
        {attempt.kind === 'initial' ? 'Initial attempt' : `Rerun #${attempt.attemptNumber}`} — {attempt.status} · {attempt.selectedRefs.length} selected · {attempt.results.filter((result) => result.executionStatus === 'passed').length} passed
      </summary>
      <div className="flex flex-col gap-2 py-3 text-sm">
        <p>{new Date(attempt.createdAt).toLocaleString()}</p>
        {['reserved', 'pending'].includes(attempt.status) && <>
          <p role="status">Waiting for attempt results. Existing build results are preserved.</p>
          {onFinish && <div className="flex flex-col gap-2">
            <p className="text-[var(--muted-foreground)]">If GitHub has no queued or running workflow for this attempt, mark it interrupted to allow another retry.</p>
            <Button size="sm" variant="secondary" disabled={finishing !== null} onClick={async () => {
              setFinishing(attempt.id);
              setError(null);
              try {
                await testRunsApi.finishAttempt(runId, execution.id, attempt.id);
                await onFinish();
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : 'Could not close attempt');
              } finally { setFinishing(null); }
            }}>{finishing === attempt.id ? 'Closing attempt…' : 'Mark attempt interrupted'}</Button>
          </div>}
        </>}
        {attempt.githubWorkflowUrl && <a href={attempt.githubWorkflowUrl} target="_blank" rel="noopener noreferrer" className="underline">GitHub attempt</a>}
        {attempt.reportError && <Alert variant="destructive"><AlertDescription>{attempt.reportError}</AlertDescription></Alert>}
        {attempt.cumulativeReports ? <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => void openReport(attempt.id, 'allure')}>Cumulative Allure</Button>
          <Button size="sm" variant="secondary" onClick={() => void openReport(attempt.id, 'junit')}>Cumulative JUnit</Button>
        </div> : <p className="text-[var(--muted-foreground)]">Cumulative reports are not available yet.</p>}
        <Button size="sm" variant="secondary" onClick={async () => {
          try {
            const response = await testRunsApi.attemptEvidenceLinks(runId, execution.id, attempt.id);
            setEvidence((previous) => ({ ...previous, [attempt.id]: response.data }));
          } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load evidence'); }
        }}>Load attempt attachments</Button>
        {evidence[attempt.id]?.map((attachment) => <a key={attachment.id} href={attachment.url} target="_blank" rel="noopener noreferrer" className="underline">{attachment.name}</a>)}
        {evidence[attempt.id]?.length === 0 && <p>No attachments recorded for this attempt.</p>}
        {attempt.results.map((result) => <details key={result.itemId}>
          <summary className="cursor-pointer">{result.tcRefId}: {result.executionStatus}</summary>
          {result.errorLog && <pre className="max-h-64 overflow-auto whitespace-pre-wrap">{result.errorLog}</pre>}
          {result.stepStatuses?.map((step) => <p key={step.index}>{step.stepName ?? `Step ${step.index + 1}`}: {step.status}</p>)}
        </details>)}
        {attempt.diagnostics?.driftedRefs.map((line) => <p key={line}>{line}</p>)}
      </div>
      <Separator />
    </details>)}
  </section>;
}
