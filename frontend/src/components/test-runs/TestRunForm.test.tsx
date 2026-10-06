import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestRunForm from './TestRunForm';

const { mockPush, mockCreate, mockListWorkflows, mockListBranches } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockCreate: vi.fn(),
  mockListWorkflows: vi.fn(),
  mockListBranches: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: { create: mockCreate },
}));

vi.mock('@/lib/api/test-suite-plans', () => ({
  testSuitePlansApi: {
    listWorkflows: mockListWorkflows,
  },
}));

vi.mock('@/lib/api/github', () => ({
  githubApi: { listBranches: mockListBranches },
}));

vi.mock('@/components/test-cases/TestCaseSelectionExplorer', () => ({
  default: ({ onChange, onOutlineSelectionsChange }: any) => (
    <div>
      <button type="button" data-testid="selector-add" onClick={() => onChange([101, 102])}>select test cases</button>
      {onOutlineSelectionsChange && (
        <button type="button" data-testid="selector-outline" onClick={() => {
          onChange([101]);
          onOutlineSelectionsChange({ 101: [0, 2] });
        }}>select outline rows</button>
      )}
    </div>
  ),
}));

vi.mock('@/components/ui/Select', () => ({
  Select: ({ value, onValueChange, children }: any) => <div data-value={value}>{children}</div>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ value, children }: any) => <button type="button" onClick={() => {}} data-value={value}>{children}</button>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockCreate.mockResolvedValue({ data: { id: 900 } });
  mockListWorkflows.mockResolvedValue({
    data: [{
      id: 7,
      name: 'CI',
      workflowFile: 'ci.yml',
      githubRepoName: 'automation-repo',
      defaultBranch: 'develop',
      isDefault: true,
    }],
  });
  mockListBranches.mockResolvedValue({
    data: [
      { name: 'develop', commitSha: 'abc', protected: true },
      { name: 'feature/login', commitSha: 'def', protected: false },
    ],
  });
});

afterEach(cleanup);

const baseProps = {
  projectId: 5,
  folders: [{ id: 1, name: 'Auth', testSuiteId: 10 }],
  testCases: [{ id: 101, title: 'Login', folderId: 1 }, { id: 102, title: 'Logout', folderId: 1 }],
  testSuites: [{ id: 10, name: 'Suite A', isDefault: true }],
  executionMode: 'manual',
} as any;

describe('TestRunForm', () => {
  it('blocks submit on explicit scope with no selected cases', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Run 1' } });
    fireEvent.click(screen.getByTestId('test-run-form-submit'));
    await waitFor(() => expect(screen.getByText('Please select at least one test case.')).toBeTruthy());
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('submits manual run and routes to detail page', async () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Run 1' } });
    fireEvent.click(screen.getByTestId('selector-add'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      name: 'Run 1',
      executionMode: 'manual',
      testCaseIds: [101, 102],
      scope: 'subset',
    }));
    expect(mockPush).toHaveBeenCalledWith('/projects/5/test-runs/900');
  });

  it('cancel routes to list page', () => {
    render(<TestRunForm {...baseProps} />);
    fireEvent.click(screen.getByTestId('test-run-form-cancel'));
    expect(mockPush).toHaveBeenCalledWith('/projects/5/test-runs');
  });

  it('shows plans and workflows settings link in automated github mode', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);

    const link = await screen.findByRole('link', { name: 'Configure GitHub workflows' });
    expect(link.getAttribute('href')).toBe('/projects/5/settings/plans-workflows');
  });

  it('loads branch suggestions and defaults to the workflow branch', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });

    expect(await screen.findByDisplayValue('develop')).toBeTruthy();
    await waitFor(() => expect(mockListBranches).toHaveBeenCalledWith(5, 'automation-repo'));
    expect(document.querySelector('option[value="feature/login"]')).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByTestId('test-run-form-next'));
    fireEvent.click(screen.getByDisplayValue('full'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      executionMode: 'automated',
      branch: 'develop',
    }));
  });

  it('accepts a manually entered branch or tag', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Tag Run' } });
    const branchInput = await screen.findByTestId('test-run-form-branch');
    await waitFor(() => expect((branchInput as HTMLInputElement).value).toBe('develop'));
    fireEvent.change(branchInput, { target: { value: 'release/v2.0' } });
    fireEvent.click(screen.getByTestId('test-run-form-next'));
    fireEvent.click(screen.getByDisplayValue('full'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      branch: 'release/v2.0',
    })));
  });

  it('submits explicit Scenario Outline row membership for an automated run', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Outline Run' } });
    await waitFor(() => expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('test-run-form-next'));
    fireEvent.click(screen.getByTestId('selector-outline'));
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      executionMode: 'automated',
      testCaseIds: [101],
      outlineSelections: [{ testCaseId: 101, rowIndexes: [0, 2] }],
    })));
  });

  it('explains why submit is blocked when the suite has no github workflow', async () => {
    mockListWorkflows.mockResolvedValueOnce({ data: [] });
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });

    const reason = await screen.findByTestId('test-run-form-blocked-reason');
    expect(reason.textContent).toContain('no GitHub workflow configured');
    expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(true);
  });

});
