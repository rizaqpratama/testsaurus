import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomatedBuildStatus, AutomatedRunActions } from './TestRunModeSections';

afterEach(cleanup);
const execution = { id: 100, executionIndex: 3, status: 'failed', commit: 'saved-sha', jobPlanYaml: 'NV_QA_TESTSAURUS_ATTEMPTS: 1', attempts: [{ status: 'completed' }] } as any;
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
    fireEvent.click(screen.getByRole('button', { name: 'Re-run failed tests (20)' }));
    expect(props.onConfirmGithubRerun).toHaveBeenCalledOnce();
    view.rerender(<AutomatedRunActions {...props} selectedExecution={{ ...execution, executionIndex: 5 }} />);
    expect(screen.getByRole('button', { name: 'Re-run failed tests (20)' }).title).toContain('Build #5');
    view.rerender(<AutomatedRunActions {...props} isCurrentSelected={false} />);
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    view.rerender(<AutomatedRunActions {...props} failedCount={0} />);
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
  });

  it.each(['running', 'ingesting'] as const)('blocks actions for a %s build', (effectiveStatus) => {
    const props = actions({ effectiveStatus });
    render(<AutomatedRunActions {...props} />);
    for (const button of screen.getAllByRole('button')) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(props.onDispatchGithub).not.toHaveBeenCalled();
    expect(props.onConfirmGithubRerun).not.toHaveBeenCalled();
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
  });

  it('keeps the selected workflow link available after completion', () => {
    const selected = { ...execution, githubWorkflowUrl: 'https://github.com/example/actions/runs/1' };
    const view = render(<AutomatedBuildStatus execution={selected} effectiveStatus="ingesting" inFlight fallbackLabel="Ingesting" />);
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toBe(selected.githubWorkflowUrl);
    view.rerender(<AutomatedBuildStatus execution={selected} effectiveStatus="completed" inFlight={false} fallbackLabel="Completed" />);
    expect(screen.getByRole('status').textContent).toBe('Completed');
    expect(screen.getByRole('status').querySelector('svg')).toBeNull();
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toBe(selected.githubWorkflowUrl);
    view.rerender(<AutomatedBuildStatus execution={{ ...selected, githubWorkflowUrl: 'https://github.com/example/actions/runs/2' }} effectiveStatus="failed" inFlight={false} fallbackLabel="Failed" />);
    expect(screen.getByRole('status').textContent).toBe('Failed');
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toContain('/runs/2');
  });
});
