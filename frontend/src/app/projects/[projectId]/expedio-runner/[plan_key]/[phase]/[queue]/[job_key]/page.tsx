'use client';

import { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ExpedioRunnerSidebar from '@/components/expedio-runner/ExpedioRunnerSidebar';
import JobTabs from '@/components/expedio-runner/JobTabs';
import TestCaseDetails from '@/components/expedio-runner/TestCaseDetails';
import { useExpedioJobStatus } from '@/hooks/useExpedioJobStatus';
import { useFetchTestCases } from '@/hooks/useFetchTestCases';

export default function JobDetailPage() {
  const params = useParams<{
    projectId: string;
    plan_key: string;
    phase: string;
    queue: string;
    job_key: string;
  }>();
  const { projectId, plan_key: buildKeyEncoded, phase: phaseEncoded, queue: queueEncoded, job_key: jobKeyEncoded } = params;
  const buildKey = decodeURIComponent(buildKeyEncoded);
  const phase = decodeURIComponent(phaseEncoded);
  const queue = decodeURIComponent(queueEncoded);
  const jobKey = decodeURIComponent(jobKeyEncoded);
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'home' | 'artifacts'>('home');

  const { phases } = useExpedioJobStatus(buildKey);
  const { testCases, isLoading, error, isTestCasesConnected } = useFetchTestCases(buildKey, phase, queue, jobKey);

  const currentJob = useMemo(() => {
    const currentPhase = phases.find((phaseGroup) => phaseGroup.phaseName === phase);
    const currentQueue = currentPhase?.queues.find((q) => q.name === queue);
    return currentQueue?.jobs.find((job) => job.shortName === jobKey) ?? null;
  }, [phases, phase, queue, jobKey]);

  const getBuildKeyFromExecutor = (executor?: string | null): string | null => {
    if (!executor) return null;
    const parts = executor.split('-executor-');
    return parts.length >= 2 ? parts[0] : null;
  };

  const executorOnly = currentJob?.executor
    ? (currentJob.executor.match(/^(.+?)-([^-]+)-(\d+)$/) ? currentJob.executor.match(/^(.+?)-([^-]+)-(\d+)$/)![2] : null)
    : null;

  const allureUrl = currentJob?.executor && executorOnly
    ? `https://bamboo-qa.ninjavan.dev/browse/${getBuildKeyFromExecutor(currentJob.executor) ?? buildKey}/artifact/${executorOnly}/Allure-Report`
    : null;

  const statusTone = (status?: string) => {
    const value = (status ?? '').toLowerCase();
    if (value === 'completed' || value === 'success') {
      return 'bg-[var(--semantic-success)]/12 text-[var(--semantic-success)]';
    }
    if (value === 'failed' || value === 'error') {
      return 'bg-[var(--semantic-error)]/12 text-[var(--semantic-error)]';
    }
    if (value === 'running' || value === 'in progress' || value === 'executing') {
      return 'bg-[var(--timeline-grep)]/16 text-[var(--timeline-grep)]';
    }
    return 'bg-[var(--surface-strong)] text-[var(--body)]';
  };

  const formatTime = (ts?: string | null) => {
    if (!ts) return '-';
    const date = new Date(ts);
    if (Number.isNaN(date.getTime())) return ts;
    return date.toLocaleString();
  };

  const formatDuration = (start?: string | null, end?: string | null) => {
    if (!start || !end) return '-';
    const startTime = new Date(start).getTime();
    const endTime = new Date(end).getTime();
    if (Number.isNaN(startTime) || Number.isNaN(endTime) || endTime < startTime) return '-';
    const diffSec = Math.floor((endTime - startTime) / 1000);
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return `${mins}m ${secs}s`;
  };

  return (
    <div className="flex h-full overflow-hidden">
      <ExpedioRunnerSidebar buildKey={buildKey} projectId={Number(projectId)} />

      <div className="flex-1 overflow-y-auto bg-[var(--canvas)]">
        <div className="mx-auto max-w-5xl px-6 py-8">
          <button
            onClick={() =>
              router.push(`/projects/${projectId}/expedio-runner/${buildKeyEncoded}`)
            }
            className="mb-6 text-[var(--body-sm)] text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
          >
            ← Back to {buildKey}
          </button>

          <div className="mb-4 rounded-[var(--rounded-lg)] border border-[var(--border)] bg-[var(--surface-card)] px-5 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-[var(--display-md)] font-normal leading-[1.25] tracking-[-0.325px] text-[var(--ink)]">
                {currentJob?.name || jobKey}
              </h1>
              <span className={`rounded-[var(--rounded-pill)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.5px] ${statusTone(currentJob?.status)}`}>
                {(currentJob?.status || 'unknown').replace(/[^a-zA-Z0-9]+/g, ' ').trim()}
              </span>
            </div>
            <p className="mt-1 text-[var(--body-sm)] text-[var(--muted)]">Phase: {phase} · Queue: {queue} · Build: {buildKey}</p>

            {currentJob ? (
              <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 border-t border-[var(--hairline-soft)] pt-3 md:grid-cols-2">
                <p className="text-[var(--body-sm)] text-[var(--body)]"><strong>Executor:</strong>{' '}
                  {currentJob.executor ? (
                    <a
                      href={`https://bamboo-qa.ninjavan.dev/browse/${currentJob.executor}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--primary)] hover:underline"
                    >
                      {currentJob.executor}
                    </a>
                  ) : (
                    'N/A'
                  )}
                </p>
                <p className="text-[var(--body-sm)] text-[var(--body)]"><strong>Start Time:</strong> {formatTime(currentJob.start_time)}</p>
                <p className="text-[var(--body-sm)] text-[var(--body)]"><strong>End Time:</strong> {formatTime(currentJob.end_time)}</p>
                <p className="text-[var(--body-sm)] text-[var(--body)]"><strong>Duration:</strong> {formatDuration(currentJob.start_time, currentJob.end_time)}</p>
              </div>
            ) : (
              <p className="mt-3 text-[var(--body-sm)] text-[var(--muted)]">Waiting for live job details...</p>
            )}
          </div>

          <JobTabs activeTab={activeTab} setActiveTab={setActiveTab} allureUrl={allureUrl} />

          {activeTab === 'home' ? (
            <TestCaseDetails
              testCases={testCases}
              isLoading={isLoading}
              error={error}
              isTestCasesConnected={isTestCasesConnected}
            />
          ) : (
            <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
              {allureUrl ? (
                <a
                  href={allureUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--primary)] hover:underline"
                >
                  View Allure Report
                </a>
              ) : (
                <div className="text-[var(--body-sm)] text-[var(--muted)]">No artifact available.</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
