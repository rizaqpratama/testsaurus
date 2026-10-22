import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomatedBuildStatus, AutomatedRunActions } from './TestRunModeSections';

afterEach(cleanup);
const execution = { id: 100, executionIndex: 3, status: 'completed' } as any;
function actions(overrides: Record<string, unknown> = {}) {
  return {
    effectiveStatus: 'completed' as const,
    selectedExecution: execution,
    selectedNeverTriggered: false,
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
    fireEvent.click(screen.getByRole('button', { name: 'Re-run Build #3' }));
    expect(props.onConfirmGithubRerun).toHaveBeenCalledOnce();
    view.rerender(<AutomatedRunActions {...props} selectedExecution={{ ...execution, executionIndex: 5 }} />);
    expect(screen.queryByRole('button', { name: 'Re-run Build #3' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Re-run Build #5' }).title).toContain('original snapshot');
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

describe('Build progress space', () => {
  it('mounts progress only in flight and removes it when switching back to a finished build', () => {
    const view = render(<AutomatedBuildStatus execution={execution} effectiveStatus="completed" inFlight={false} />);
    expect(view.container.childElementCount).toBe(0);
    view.rerender(<AutomatedBuildStatus execution={{ ...execution, githubWorkflowUrl: 'https://github.com/example/actions/runs/1' }} effectiveStatus="ingesting" inFlight />);
    expect(screen.getByRole('status').textContent).toContain('Receiving results for Execution #3');
    expect(screen.getByRole('status').textContent).toContain('This page refreshes automatically.');
    expect(screen.getByRole('link', { name: 'View workflow run' }).getAttribute('href')).toBe('https://github.com/example/actions/runs/1');
    view.rerender(<AutomatedBuildStatus execution={execution} effectiveStatus="completed" inFlight={false} />);
    expect(view.container.childElementCount).toBe(0);
  });
});
