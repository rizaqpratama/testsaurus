'use client';

import type { TestRunBambooBuild, TestRunExecution, TestRunStatus } from '@/types';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import type { TestRunIntegrationProvider } from './test-run-mode';

interface AutomatedRunActionsProps {
  provider: TestRunIntegrationProvider;
  effectiveStatus: TestRunStatus;
  selectedExecution: TestRunExecution | null;
  selectedNeverTriggered: boolean;
  dispatchingGithub: boolean;
  rerunningGithub: boolean;
  triggeringBamboo: boolean;
  bambooConfirmMode: 'run-new' | 'rerun' | null;
  bambooBuild: TestRunBambooBuild | null;
  onDispatchGithub: () => void;
  onConfirmGithubRerun: () => void;
  onConfirmBamboo: (mode: 'run-new' | 'rerun') => void;
}

export function AutomatedRunActions({
  provider,
  effectiveStatus,
  selectedExecution,
  selectedNeverTriggered,
  dispatchingGithub,
  rerunningGithub,
  triggeringBamboo,
  bambooConfirmMode,
  bambooBuild,
  onDispatchGithub,
  onConfirmGithubRerun,
  onConfirmBamboo,
}: AutomatedRunActionsProps) {
  if (provider === 'bamboo') {
    if (effectiveStatus === 'pending') {
      return (
        <Button type="button" size="xs" onClick={() => onConfirmBamboo('rerun')} disabled={triggeringBamboo}>
          {triggeringBamboo ? 'Running...' : 'Run Build'}
        </Button>
      );
    }

    if (effectiveStatus === 'running') {
      return (
        <div className="flex items-center gap-2">
          <Button type="button" size="xs" disabled>Run New Build</Button>
          <Button type="button" size="xs" variant="secondary" disabled>Re Run Build</Button>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-2">
        <Button type="button" size="xs" onClick={() => onConfirmBamboo('run-new')} disabled={triggeringBamboo}>
          {triggeringBamboo && bambooConfirmMode === 'run-new' ? 'Running...' : 'Run New Build'}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="secondary"
          onClick={() => onConfirmBamboo('rerun')}
          disabled={triggeringBamboo || !bambooBuild}
        >
          {triggeringBamboo && bambooConfirmMode === 'rerun' ? 'Running...' : 'Re Run Build'}
        </Button>
      </div>
    );
  }

  const githubTriggerBusy = dispatchingGithub || rerunningGithub;
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        size="xs"
        onClick={onDispatchGithub}
        disabled={githubTriggerBusy || effectiveStatus === 'running' || effectiveStatus === 'ingesting'}
        data-testid="github-dispatch-btn"
      >
        {dispatchingGithub ? 'Dispatching...' : 'Trigger GitHub Build'}
      </Button>
      {!selectedNeverTriggered && (
        <Button
          type="button"
          size="xs"
          variant="secondary"
          onClick={onConfirmGithubRerun}
          disabled={githubTriggerBusy || !selectedExecution || effectiveStatus === 'running' || effectiveStatus === 'ingesting'}
          title={`Re-run Execution #${selectedExecution?.executionIndex ?? ''} in place`}
          data-testid="github-rerun-btn"
        >
          {rerunningGithub ? 'Re-running...' : `Re Run Build${selectedExecution ? ` #${selectedExecution.executionIndex}` : ''}`}
        </Button>
      )}
    </div>
  );
}

export function AutomatedBuildStatus({
  provider,
  execution,
  effectiveStatus,
  inFlight,
}: {
  provider: TestRunIntegrationProvider;
  execution: TestRunExecution | null;
  effectiveStatus: TestRunStatus;
  inFlight: boolean;
}) {
  return (
    <div className="min-h-[2.375rem]" data-testid="build-in-flight-slot">
      {inFlight && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-[var(--body-sm)] text-[var(--body)]"
          role="status"
          data-testid="build-in-flight-banner"
        >
          <Spinner className="h-4 w-4 text-[var(--muted-foreground)]" />
          <span>
            {effectiveStatus === 'ingesting'
              ? `Receiving results for Execution #${execution?.executionIndex ?? ''}…`
              : `Execution #${execution?.executionIndex ?? ''} dispatched${provider === 'bamboo' ? ' to Bamboo' : ' to GitHub'} — waiting for the build to report.`}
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
          ) : provider === 'github' ? (
            <span className="text-[var(--muted-foreground)]">Linking the workflow run…</span>
          ) : null}
          <span className="text-[var(--muted-foreground)]">This page refreshes automatically.</span>
        </div>
      )}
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

export function AutomatedResultsNotice() {
  return (
    <p
      className="rounded-[var(--rounded-md)] border border-[var(--border)] bg-[var(--surface-200)] px-3 py-2 text-xs text-[var(--muted-foreground)]"
      data-testid="results-locked-notice"
    >
      Results on this run are reported by the automation pipeline and cannot be edited by hand. Notes,
      assignees and attachments are still yours to change.
    </p>
  );
}
