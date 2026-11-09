'use client';

import { TEST_RUN_STATUS_LABELS } from '@testsaurus/shared';
import type { TestRunExecution, TestRunStatus } from '@/types';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { ExternalLink, Play, RotateCcw, Square } from 'lucide-react';

interface AutomatedRunActionsProps {
  effectiveStatus: TestRunStatus;
  selectedExecution: TestRunExecution | null;
  selectedNeverTriggered: boolean;
  dispatchingGithub: boolean;
  rerunningGithub: boolean;
  onDispatchGithub: () => void;
  onConfirmGithubRerun: () => void;
  onStopGithub?: () => void;
  stoppingGithub?: boolean;
  canStopBuild?: boolean;
  showRerun?: boolean;
  failedCount?: number;
  isCurrentSelected?: boolean;
  /** Another execution of this test run is already in flight. */
  buildSlotBusy?: boolean;
}

export function AutomatedRunActions({
  effectiveStatus,
  selectedExecution,
  selectedNeverTriggered,
  dispatchingGithub,
  rerunningGithub,
  onDispatchGithub,
  onConfirmGithubRerun,
  onStopGithub,
  stoppingGithub = false,
  canStopBuild = false,
  showRerun = true,
  failedCount = 0,
  isCurrentSelected = true,
  buildSlotBusy = false,
}: AutomatedRunActionsProps) {
  const githubTriggerBusy = dispatchingGithub || rerunningGithub;
  const selectedInFlight = effectiveStatus === 'pending' || effectiveStatus === 'running' || effectiveStatus === 'ingesting' || effectiveStatus === 'stopping';
  const slotBusy = selectedInFlight || buildSlotBusy;
  const canRetry = !!selectedExecution?.commit && !!selectedExecution?.githubRunId;
  const stopDisabled = !canStopBuild || stoppingGithub || effectiveStatus === 'stopping';
  return (
    <div role="group" aria-label="GitHub build actions" className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:shrink-0 lg:justify-end">
      {slotBusy ? (
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="border-[var(--border-medium)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--surface-300)] hover:text-[var(--foreground)]"
          onClick={onStopGithub}
          disabled={stopDisabled}
          title={canStopBuild ? 'Stop the active GitHub workflow run' : 'Wait until this build is linked to a workflow run'}
          data-testid="github-stop-btn"
        >
          <Square className="h-4 w-4 shrink-0" aria-hidden="true" />
          {stoppingGithub || effectiveStatus === 'stopping' ? 'Stopping…' : 'Stop Build'}
        </Button>
      ) : (
      <Button
        type="button"
        size="lg"
        variant="cta"
        onClick={onDispatchGithub}
        disabled={githubTriggerBusy}
        data-testid="github-dispatch-btn"
      >
        <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
        {dispatchingGithub ? 'Dispatching...' : 'Trigger GitHub Build'}
      </Button>
      )}
      {!slotBusy && showRerun && isCurrentSelected && failedCount > 0 && selectedExecution && !selectedNeverTriggered && (
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="border-[var(--border-medium)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--surface-300)] hover:text-[var(--foreground)]"
          onClick={onConfirmGithubRerun}
          disabled={!canRetry || githubTriggerBusy || slotBusy}
          title={canRetry ? `Retry only failed scenarios in Build #${selectedExecution.executionIndex}` : 'Start a new build when the workflow run is not linked yet'}
          data-testid="github-rerun-btn"
        >
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
          {rerunningGithub ? 'Re-running...' : `Re-run failed tests (${failedCount})`}
        </Button>
      )}
    </div>
  );
}

/** Latest completed native GitHub attempt reflected in ingest (not the in-flight one). */
function reportedRunAttempt(execution: TestRunExecution | null): number | null {
  const accepted = execution?.lastAcceptedGithubRunAttempt;
  if (typeof accepted === 'number' && Number.isSafeInteger(accepted) && accepted > 0) return accepted;
  return (execution?.ingestHistory ?? []).reduce<number | null>((latest, entry) => {
    const attempt = entry.githubRunAttempt;
    if (typeof attempt !== 'number' || !Number.isSafeInteger(attempt) || attempt < 1) return latest;
    return Math.max(latest ?? 1, attempt);
  }, null);
}

/** Prefix for the status pill — while a native rerun is active, show the *next* attempt number. */
export function githubAttemptStatusPrefix(
  execution: TestRunExecution | null,
  effectiveStatus: TestRunStatus,
  inFlight: boolean,
): string | null {
  const lastCompleted = reportedRunAttempt(execution);
  if (
    inFlight
    && lastCompleted != null
    && (effectiveStatus === 'pending' || effectiveStatus === 'running' || effectiveStatus === 'ingesting')
  ) {
    const inProgressAttempt = lastCompleted + 1;
    return inProgressAttempt <= 1 ? 'First run' : `Re-run #${inProgressAttempt}`;
  }
  if (lastCompleted == null) return null;
  return lastCompleted === 1 ? 'First run' : `Re-run #${lastCompleted}`;
}

function lastCompletedResultsHint(execution: TestRunExecution | null, inFlight: boolean): boolean {
  return inFlight && reportedRunAttempt(execution) != null;
}

const WORKFLOW_LINK_HINT = 'The GitHub run name must match this build.';

function workflowLinkNotice(
  execution: TestRunExecution | null,
  effectiveStatus: TestRunStatus,
  inFlight: boolean,
): string | null {
  if (execution?.githubWorkflowUrl) return null;
  if (inFlight) return `Resolving workflow link… ${WORKFLOW_LINK_HINT}`;
  const dispatched = Boolean(execution?.startedAt || execution?.githubRunId);
  const terminal = effectiveStatus === 'completed' || effectiveStatus === 'failed' || effectiveStatus === 'partial' || effectiveStatus === 'timed_out' || effectiveStatus === 'cancelled';
  return dispatched && terminal ? `Workflow link unavailable. ${WORKFLOW_LINK_HINT}` : null;
}

export function executionHasAllureSource(execution: TestRunExecution | null | undefined): boolean {
  if (!execution) return false;
  if (execution.hasAllureSource) return true;
  return (execution.ingestHistory ?? []).some((entry) => Boolean(entry.sourceDigest));
}

export function AutomatedBuildStatus({
  execution,
  effectiveStatus,
  inFlight,
  fallbackLabel,
  onRecoverWorkflowLink,
  reportHref,
}: {
  execution: TestRunExecution | null;
  effectiveStatus: TestRunStatus;
  inFlight: boolean;
  fallbackLabel: string;
  onRecoverWorkflowLink?: () => void;
  reportHref?: string | null;
}) {
  const label = effectiveStatus === 'pending'
    ? (execution?.githubWorkflowUrl ? 'Running on GitHub' : 'Waiting for GitHub results')
    : effectiveStatus === 'ingesting' ? 'Receiving results'
    : TEST_RUN_STATUS_LABELS[effectiveStatus] ?? fallbackLabel;
  const attemptPrefix = githubAttemptStatusPrefix(execution, effectiveStatus, inFlight);
  const linkNotice = workflowLinkNotice(execution, effectiveStatus, inFlight);
  const reportAttempt = reportedRunAttempt(execution);
  const statusTitle = inFlight
    ? lastCompletedResultsHint(execution, inFlight)
      ? 'GitHub is running again. Scenario results below stay from the last ingest until the new one lands. This page refreshes automatically.'
      : 'Waiting for GitHub to report. This page refreshes automatically.'
    : undefined;

  return (
    <div className="flex max-w-full flex-nowrap items-center gap-x-3">
      <span
        role="status"
        data-testid="run-status"
        title={statusTitle}
        className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[var(--border-medium)] bg-[var(--card)] px-3 py-1 text-sm font-medium text-[var(--foreground)]"
      >
        {inFlight && <Spinner className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]" />}
        {attemptPrefix != null && <span data-testid="github-run-attempt" className="text-[var(--muted-foreground)]">
          {attemptPrefix}{' · '}
        </span>}
        {label}
      </span>
      {execution?.githubWorkflowUrl ? (
        <a
          href={execution.githubWorkflowUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm py-1 text-xs text-[var(--primary)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          View workflow run
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      ) : linkNotice ? (
        <span className="inline-flex items-center gap-2">
          <span data-testid="workflow-link-status" className="whitespace-nowrap text-xs text-[var(--muted-foreground)]">{linkNotice}</span>
          {!inFlight && onRecoverWorkflowLink ? (
            <button
              type="button"
              data-testid="workflow-link-retry"
              onClick={onRecoverWorkflowLink}
              className="whitespace-nowrap text-xs text-[var(--primary)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              Retry
            </button>
          ) : null}
        </span>
      ) : null}
      {reportHref ? (
        <a
          href={reportHref}
          target="_blank"
          rel="noreferrer noopener"
          data-testid="view-allure-report"
          title={reportAttempt == null ? undefined : inFlight
            ? `Shows results from GitHub attempt ${reportAttempt}. It updates when the running re-run is ingested.`
            : `Merged results as of GitHub attempt ${reportAttempt}.`}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm py-1 text-xs text-[var(--primary)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          View Allure Report
          {reportAttempt != null && (
            <span data-testid="allure-report-attempt" className="text-[var(--muted-foreground)]">
              · attempt {reportAttempt}{inFlight ? ', re-run in progress' : ''}
            </span>
          )}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      ) : execution && !inFlight && !executionHasAllureSource(execution) && (execution.hasAllureSource === false || Array.isArray(execution.ingestHistory)) ? (
        <span data-testid="allure-report-unavailable" className="whitespace-nowrap text-xs text-[var(--muted-foreground)]">
          Allure report not available
        </span>
      ) : null}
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
      variant="cta"
      onClick={onStart}
      disabled={starting}
    >
      {starting ? 'Starting...' : 'Start execution'}
    </Button>
  );
}
