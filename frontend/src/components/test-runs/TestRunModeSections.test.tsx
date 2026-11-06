import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomatedBuildStatus, AutomatedRunActions, executionHasAllureSource } from './TestRunModeSections';

afterEach(cleanup);
const execution = { id: 100, executionIndex: 3, status: 'failed', commit: 'saved-sha', githubRunId: '900', jobPlanYaml: 'NV_QA_TESTSAURUS_PLAN: 1' } as any;
function actions(overrides: Record<string, unknown> = {}) {
  return {
    effectiveStatus: 'completed' as const,
    selectedExecution: execution,
    selectedNeverTriggered: false,
    failedCount: 20,
    isCurrentSelected: true,
    dispatchingGithub: false,
    rerunningGithub: false,
    onDispatchGithub: vi.fn(),
    onConfirmGithubRerun: vi.fn(),
    ...overrides,
  };
}

describe('GitHub build action group', () => {
  it('names the selected build and keeps trigger and rerun actions separate', () => {
    const props = actions();
    const view = render(<AutomatedRunActions {...props} />);
    expect(screen.getByRole('group', { name: 'GitHub build actions' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Trigger GitHub Build' }));
    expect(props.onDispatchGithub).toHaveBeenCalledOnce();
    expect(props.onConfirmGithubRerun).not.toHaveBeenCalled();
    const rerun = screen.getByRole('button', { name: 'Re-run failed tests (20)' }) as HTMLButtonElement;
    expect(rerun.disabled).toBe(false);
    expect(rerun.className).toContain('text-[var(--foreground)]');
    fireEvent.click(rerun);
    expect(props.onConfirmGithubRerun).toHaveBeenCalledOnce();
    view.rerender(<AutomatedRunActions {...props} selectedExecution={{ ...execution, executionIndex: 5 }} />);
    expect(screen.getByRole('button', { name: 'Re-run failed tests (20)' }).title).toContain('Build #5');
    view.rerender(<AutomatedRunActions {...props} isCurrentSelected={false} />);
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    view.rerender(<AutomatedRunActions {...props} failedCount={0} />);
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
  });

  it.each(['pending', 'running', 'ingesting'] as const)('offers only Stop while a %s build is active', (effectiveStatus) => {
    const props = actions({ effectiveStatus });
    render(<AutomatedRunActions {...props} />);
    expect(screen.queryByTestId('github-dispatch-btn')).toBeNull();
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    expect(screen.queryByTestId('active-build-feedback')).toBeNull();
    const stop = screen.getByTestId('github-stop-btn') as HTMLButtonElement;
    expect(stop.disabled).toBe(true);
    fireEvent.click(stop);
    expect(props.onDispatchGithub).not.toHaveBeenCalled();
  });

  it('offers only Stop while another build on the run is active', () => {
    const props = actions({ buildSlotBusy: true });
    render(<AutomatedRunActions {...props} />);
    expect(screen.queryByTestId('github-dispatch-btn')).toBeNull();
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    expect((screen.getByTestId('github-stop-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(props.onDispatchGithub).not.toHaveBeenCalled();
  });

  it('keeps Stop disabled once the build is stopping', () => {
    const onStopGithub = vi.fn();
    render(<AutomatedRunActions {...actions({ effectiveStatus: 'stopping', canStopBuild: true, onStopGithub })} />);
    const stop = screen.getByRole('button', { name: 'Stopping…' }) as HTMLButtonElement;
    expect(stop.disabled).toBe(true);
    fireEvent.click(stop);
    expect(onStopGithub).not.toHaveBeenCalled();
  });

  it('offers Stop Build for the active linked workflow run', () => {
    const onStopGithub = vi.fn();
    render(<AutomatedRunActions {...actions({ effectiveStatus: 'running', canStopBuild: true, onStopGithub })} />);
    const stop = screen.getByRole('button', { name: 'Stop Build' }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    expect(stop.className).toContain('text-[var(--foreground)]');
    expect(stop.className).not.toContain('0.6');
    expect(screen.queryByTestId('github-dispatch-btn')).toBeNull();
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    fireEvent.click(stop);
    expect(onStopGithub).toHaveBeenCalledOnce();
  });

  it.each(['dispatchingGithub', 'rerunningGithub'])('blocks duplicate requests while %s', (busy) => {
    const props = actions({ [busy]: true });
    render(<AutomatedRunActions {...props} />);
    for (const button of screen.getAllByRole('button')) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(screen.getByText(busy === 'dispatchingGithub' ? 'Dispatching...' : 'Re-running...')).toBeTruthy();
    expect(props.onDispatchGithub).not.toHaveBeenCalled();
    expect(props.onConfirmGithubRerun).not.toHaveBeenCalled();
  });

  it('offers only a new trigger when a build has never been dispatched or no execution is selected', () => {
    const props = actions({ selectedNeverTriggered: true });
    const view = render(<AutomatedRunActions {...props} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    view.rerender(<AutomatedRunActions {...props} selectedNeverTriggered={false} selectedExecution={null} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Trigger GitHub Build' })).toBeTruthy();
  });
});

describe('Automated status pill', () => {
  it.each([
    [1, 'completed', 'Completed', 'First run · Completed'],
    [2, 'failed', 'Failed', 'Re-run #2 · Failed'],
    [2, 'running', 'Running', 'Re-run #3 · Running'],
  ] as const)('shows native attempt %s alongside its %s status', (attempt, effectiveStatus, fallbackLabel, expected) => {
    render(<AutomatedBuildStatus execution={{ ...execution, lastAcceptedGithubRunAttempt: attempt }} effectiveStatus={effectiveStatus} inFlight={effectiveStatus === 'running'} fallbackLabel={fallbackLabel} />);
    expect(screen.getByRole('status').textContent).toBe(expected);
    expect(screen.queryByText(/Digest:/)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Workflow run attempts' })).toBeNull();
  });

  it('uses the accepted attempt, with native history as a fallback, for the selected build', () => {
    const history = [{ githubRunAttempt: 3 }, { githubRunAttempt: 1 }, { githubRunAttempt: 2 }];
    const view = render(<AutomatedBuildStatus execution={{ ...execution, ingestHistory: history }} effectiveStatus="failed" inFlight={false} fallbackLabel="Failed" />);
    expect(screen.getByRole('status').textContent).toBe('Re-run #3 · Failed');
    view.rerender(<AutomatedBuildStatus execution={{ ...execution, lastAcceptedGithubRunAttempt: 2, ingestHistory: history }} effectiveStatus="completed" inFlight={false} fallbackLabel="Completed" />);
    expect(screen.getByRole('status').textContent).toBe('Re-run #2 · Completed');
  });

  it('does not infer an attempt number from legacy report count', () => {
    render(<AutomatedBuildStatus execution={{ ...execution, ingestHistory: [{ githubRunAttempt: null }, { githubRunAttempt: null }] }} effectiveStatus="failed" inFlight={false} fallbackLabel="Failed" />);
    expect(screen.getByRole('status').textContent).toBe('Failed');
    expect(screen.queryByTestId('github-run-attempt')).toBeNull();
  });

  it('shows the next native attempt while a failed-only rerun is in flight', () => {
    render(
      <AutomatedBuildStatus
        execution={{ ...execution, lastAcceptedGithubRunAttempt: 1, githubWorkflowUrl: 'https://github.com/example/actions/runs/1' }}
        effectiveStatus="running"
        inFlight
        fallbackLabel="Running"
      />,
    );
    expect(screen.getByRole('status').textContent).toBe('Re-run #2 · Running');
    expect(screen.getByRole('status').title).toContain('last ingest');
  });

  it.each([
    ['pending', 'Waiting for GitHub results'],
    ['running', 'Running'],
    ['ingesting', 'Receiving results'],
  ] as const)('shows %s progress in the status label without a banner', (effectiveStatus, label) => {
    render(<AutomatedBuildStatus execution={execution} effectiveStatus={effectiveStatus} inFlight fallbackLabel="Pending" />);
    expect(screen.getByRole('status').textContent).toBe(label);
    expect(screen.getByRole('status').title).toContain('refreshes automatically');
    expect(screen.getByRole('status').querySelector('svg')).toBeTruthy();
    expect(screen.queryByTestId('build-in-flight-banner')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByTestId('workflow-link-status').textContent).toBe('Resolving workflow link… The GitHub run name must match this build.');
  });

  it('says when a finished build has no workflow link', () => {
    render(<AutomatedBuildStatus execution={{ ...execution, startedAt: '2026-01-01T00:00:00.000Z', githubWorkflowUrl: null }} effectiveStatus="failed" inFlight={false} fallbackLabel="Failed" />);
    expect(screen.getByTestId('workflow-link-status').textContent).toBe('Workflow link unavailable. The GitHub run name must match this build.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('keeps the selected workflow link available after completion', () => {
    const selected = { ...execution, githubWorkflowUrl: 'https://github.com/example/actions/runs/1' };
    const view = render(<AutomatedBuildStatus execution={selected} effectiveStatus="pending" inFlight fallbackLabel="Pending" />);
    expect(screen.getByRole('status').textContent).toBe('Running on GitHub');
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toBe(selected.githubWorkflowUrl);
    view.rerender(<AutomatedBuildStatus execution={selected} effectiveStatus="ingesting" inFlight fallbackLabel="Ingesting" />);
    view.rerender(<AutomatedBuildStatus execution={selected} effectiveStatus="completed" inFlight={false} fallbackLabel="Completed" />);
    expect(screen.getByRole('status').textContent).toBe('Completed');
    expect(screen.getByRole('status').querySelector('svg')).toBeNull();
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toBe(selected.githubWorkflowUrl);
    view.rerender(<AutomatedBuildStatus execution={{ ...selected, githubWorkflowUrl: 'https://github.com/example/actions/runs/2' }} effectiveStatus="failed" inFlight={false} fallbackLabel="Failed" />);
    expect(screen.getByRole('status').textContent).toBe('Failed');
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toContain('/runs/2');
  });

  it('says when a finished build has no Allure results', () => {
    render(
      <AutomatedBuildStatus
        execution={{ ...execution, hasAllureSource: false }}
        effectiveStatus="completed"
        inFlight={false}
        fallbackLabel="Completed"
      />,
    );
    expect(screen.getByTestId('allure-report-unavailable').textContent).toBe('Allure report not available');
    expect(screen.queryByRole('link', { name: 'View Allure Report' })).toBeNull();
  });

  it('treats a stored ingest digest as an Allure source', () => {
    const withDigest = { ...execution, ingestHistory: [{ id: 1, sourceDigest: 'abc', githubRunAttempt: 5, githubRunId: '1', createdAt: '2026-01-01' }] };
    expect(executionHasAllureSource(withDigest)).toBe(true);
    expect(executionHasAllureSource({ ...execution, ingestHistory: [{ id: 1, sourceDigest: null, githubRunAttempt: 1, githubRunId: null, createdAt: '2026-01-01' }] })).toBe(false);
    render(
      <AutomatedBuildStatus
        execution={{ ...execution, ingestHistory: [{ id: 1, sourceDigest: 'abc', githubRunAttempt: 5, githubRunId: '1', createdAt: '2026-01-01' }] }}
        effectiveStatus="completed"
        inFlight={false}
        fallbackLabel="Completed"
        reportHref="/projects/1/test-runs/142/reports?build=4"
      />,
    );
    expect(screen.getByRole('link', { name: /View Allure Report/ }).getAttribute('href')).toContain('build=4');
    expect(screen.getByTestId('allure-report-attempt').textContent).toContain('attempt 5');
  });

  it('flags that the report predates a running re-run', () => {
    render(
      <AutomatedBuildStatus
        execution={{ ...execution, lastAcceptedGithubRunAttempt: 4 }}
        effectiveStatus="running"
        inFlight
        fallbackLabel="Running"
        reportHref="/projects/1/test-runs/142/reports?build=4"
      />,
    );
    expect(screen.getByTestId('allure-report-attempt').textContent).toContain('attempt 4, re-run in progress');
    expect(screen.getByTestId('view-allure-report').getAttribute('title')).toContain('attempt 4');
  });

  it('opens the selected build report in a new tab', () => {
    render(
      <AutomatedBuildStatus
        execution={execution}
        effectiveStatus="completed"
        inFlight={false}
        fallbackLabel="Completed"
        reportHref="/projects/1/test-runs/10/reports?build=3"
      />,
    );
    const link = screen.getByRole('link', { name: 'View Allure Report' });
    expect(link.getAttribute('href')).toBe('/projects/1/test-runs/10/reports?build=3');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});
