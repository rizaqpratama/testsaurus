'use client';

import type { TestRunExecution, TestRunStatus } from '@/types';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

interface AutomatedRunActionsProps {
  effectiveStatus: TestRunStatus;
  selectedExecution: TestRunExecution | null;
  selectedNeverTriggered: boolean;
  dispatchingGithub: boolean;
  rerunningGithub: boolean;
  onDispatchGithub: () => void;
  onConfirmGithubRerun: () => void;
}

export function AutomatedRunActions({
  effectiveStatus,
  selectedExecution,
  selectedNeverTriggered,
  dispatchingGithub,
  rerunningGithub,
  onDispatchGithub,
  onConfirmGithubRerun,
}: AutomatedRunActionsProps) {
  const githubTriggerBusy = dispatchingGithub || rerunningGithub;
  return (
    <div role="group" aria-label="GitHub build actions" className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:shrink-0 lg:justify-end">
      <Button
        type="button"
        size="lg"
        variant="cta"
        onClick={onDispatchGithub}
        disabled={githubTriggerBusy || effectiveStatus === 'running' || effectiveStatus === 'ingesting'}
        data-testid="github-dispatch-btn"
      >
        {dispatchingGithub ? 'Dispatching...' : 'Trigger GitHub Build'}
      </Button>
      {selectedExecution && !selectedNeverTriggered && (
        <Button
          type="button"
          size="lg"
          variant="secondary"
          className="border-[var(--border-medium)]"
          onClick={onConfirmGithubRerun}
          disabled={githubTriggerBusy || effectiveStatus === 'running' || effectiveStatus === 'ingesting'}
          title={`Re-run Build #${selectedExecution.executionIndex} using its original snapshot`}
          data-testid="github-rerun-btn"
        >
          {rerunningGithub ? 'Re-running...' : `Re-run Build #${selectedExecution.executionIndex}`}
        </Button>
      )}
    </div>
  );
}

export function AutomatedBuildStatus({
  execution,
  effectiveStatus,
  inFlight,
}: {
  execution: TestRunExecution | null;
  effectiveStatus: TestRunStatus;
  inFlight: boolean;
}) {
  if (!inFlight) return null;

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-[var(--body-sm)] text-[var(--body)]"
      role="status"
      data-testid="build-in-flight-banner"
    >
      <Spinner className="h-4 w-4 text-[var(--muted-foreground)]" />
      <span>
        {effectiveStatus === 'ingesting'
          ? `Receiving results for Execution #${execution?.executionIndex ?? ''}…`
          : `Execution #${execution?.executionIndex ?? ''} dispatched to GitHub — waiting for the build to report.`}
      </span>
      {execution?.githubWorkflowUrl ? (
        <a
          href={execution.githubWorkflowUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="font-semibold text-[var(--primary)] hover:underline"
        >
          View workflow run
        </a>
      ) : (
        <span className="text-[var(--muted-foreground)]">Linking the workflow run…</span>
      )}
      <span className="text-[var(--muted-foreground)]">This page refreshes automatically.</span>
    </div>
  );
}

export function ManualRunActions({
  starting,
  onStart,
}: {
  starting: boolean;
  onStart: () => void;
}) {
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      onClick={onStart}
      disabled={starting}
      data-testid="start-execution-btn"
    >
      {starting ? 'Starting…' : 'Start New Execution'}
    </Button>
  );
}
