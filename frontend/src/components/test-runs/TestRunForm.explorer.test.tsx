import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TestRunForm from './TestRunForm';

const { listByFolder, listWorkflows, listBranches, createRun } = vi.hoisted(() => ({
  listByFolder: vi.fn(), listWorkflows: vi.fn(), listBranches: vi.fn(), createRun: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/api/test-runs', () => ({ testRunsApi: { create: createRun } }));
vi.mock('@/lib/api/test-suite-plans', () => ({ testSuitePlansApi: { listWorkflows } }));
vi.mock('@/lib/api/github', () => ({ githubApi: { listBranches } }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { listByFolder } }));
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 40,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 40, size: 40, key: index })),
  }),
}));

class FormErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error
      ? <p data-testid="form-render-error">{this.state.error}</p>
      : this.props.children;
  }
}

const testCase = { id: 101, refId: 'TC-101', title: 'Login success', folderId: 1, content: 'Given user logs in', tags: [] };
const baseProps = {
  projectId: 1,
  folders: [{ id: 1, name: 'Auth', testSuiteId: 10, parentId: null }],
  folderCounts: { 1: 1 },
  testSuites: [{ id: 10, name: 'Suite A', isDefault: true }],
} as any;

beforeEach(() => {
  vi.clearAllMocks();
  // Let the error boundary expose render failures without flooding the runner.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  listByFolder.mockResolvedValue({ data: [testCase], meta: { pages: 1, total: 1 } });
  listWorkflows.mockResolvedValue({ data: [{
    id: 7, name: 'CI', workflowFile: 'ci.yml', githubRepoName: 'automation', defaultBranch: 'main', isDefault: true,
  }] });
  listBranches.mockResolvedValue({ data: [{ name: 'main' }] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('TestRunForm with the real selection explorer', () => {
  it.each(['manual', 'automated'] as const)('settles after lazy loading and selection in a %s run', async (executionMode) => {
    render(<FormErrorBoundary><TestRunForm {...baseProps} executionMode={executionMode} /></FormErrorBoundary>);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Regression run' } });
    if (executionMode === 'automated') {
      await waitFor(() => expect(screen.queryByText(/No GitHub workflows configured/)).toBeNull());
      const workflowPicker = screen.getAllByRole('combobox').find((element) => element.tagName === 'BUTTON');
      fireEvent.keyDown(workflowPicker!, { key: 'Enter' });
      fireEvent.click(await screen.findByRole('option', { name: 'CI (ci.yml)' }));
      await waitFor(() => {
        const next = screen.getByTestId('test-run-form-next') as HTMLButtonElement;
        expect(next.disabled, next.title).toBe(false);
      });
      fireEvent.click(screen.getByTestId('test-run-form-next'));
    }

    fireEvent.click(await screen.findByTestId('testcase-selector-folder-1-toggle'));
    const checkbox = await screen.findByTestId('testcase-selector-tc-101');
    expect(screen.queryByTestId('form-render-error')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Sort test cases by' })).toBeTruthy();
    fireEvent.click(checkbox);
    expect((checkbox as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('1 selected · 1 of 1 visible')).toBeTruthy();
    fireEvent.click(checkbox);
    expect((checkbox as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText('0 selected · 0 of 1 visible')).toBeTruthy();
    expect(screen.queryByTestId('form-render-error')).toBeNull();
    expect(listByFolder).toHaveBeenCalledTimes(1);
    expect(createRun).not.toHaveBeenCalled();
  });
});
