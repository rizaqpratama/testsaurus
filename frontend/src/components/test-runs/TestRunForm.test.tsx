import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestRunForm from './TestRunForm';

const { mockPush, mockCreate, mockListWorkflows, mockListBranches, mockListAllByProject, mockListTestDataProfiles } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockCreate: vi.fn(),
  mockListWorkflows: vi.fn(),
  mockListBranches: vi.fn(),
  mockListAllByProject: vi.fn(),
  mockListTestDataProfiles: vi.fn(),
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
  githubApi: {
    listBranches: mockListBranches,
    listTestDataProfiles: mockListTestDataProfiles,
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  listAllByProject: mockListAllByProject,
  testCasesApi: { get: vi.fn() },
}));

vi.mock('@/types', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/types')>();
  return {
    ...actual,
    validateExecutionLayoutAgainstSelection: () => [],
  };
});

vi.mock('@/components/test-cases/TestCaseSelectionExplorer', () => ({
  default: ({ knownTestCases, selected, onLoadedCasesChange, onChange, onOutlineSelectionsChange }: any) => (
    <div>
      <span data-testid="selector-known-membership">{JSON.stringify(knownTestCases?.map(({ id, folderId }: any) => ({ id, folderId })))}</span>
      <span data-testid="selector-selected-ids">{selected.join(',')}</span>
      <button type="button" data-testid="selector-load-and-select" onClick={() => {
        onLoadedCasesChange([{ id: 101, title: 'Loaded case', refId: 'POC-1', folderId: 1, content: 'Scenario: demo' }]);
        onChange([101]);
      }}>load and select a case</button>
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

let selectOnValueChange: ((value: string) => void) | undefined;
vi.mock('@/components/ui/Select', () => ({
  Select: ({ value, onValueChange, children }: any) => {
    selectOnValueChange = onValueChange;
    return <div data-value={value}>{children}</div>;
  },
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectGroup: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ value, children }: any) => (
    <button type="button" data-value={value} onClick={() => selectOnValueChange?.(value)}>{children}</button>
  ),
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
  mockListTestDataProfiles.mockResolvedValue({ data: [] });
  mockListAllByProject.mockResolvedValue({
    data: [
      { id: 101, refId: 'POC-1', title: 'Login', folderId: 1 },
      { id: 102, refId: 'POC-2', title: 'Logout', folderId: 1 },
      { id: 103, refId: 'POC-3', title: 'Other suite', folderId: 2 },
    ],
    total: 3,
    complete: true,
  });
});

afterEach(cleanup);

const baseProps = {
  projectId: 5,
  folders: [{ id: 1, name: 'Auth', testSuiteId: 10 }],
  testCases: [
    { id: 101, refId: 'POC-1', title: 'Login', folderId: 1, tags: [{ id: 1, name: 'smoke', color: 'red' }] },
    { id: 102, refId: 'POC-2', title: 'Logout', folderId: 1, tags: [{ id: 2, name: 'follow-up', color: 'blue' }] },
  ],
  testSuites: [{ id: 10, name: 'Suite A', isDefault: true }],
  executionMode: 'manual',
} as any;

describe('TestRunForm', () => {
  async function goToAutomatedStep2() {
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });
    await waitFor(() => expect((screen.getByTestId('test-run-form-next') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('test-run-form-next'));
    await screen.findByRole('radio', { name: /Selected test cases/ });
  }

  async function goToAutomatedStep3() {
    fireEvent.click(await screen.findByRole('radio', { name: /Full suite/ }));
    await waitFor(() => expect((screen.getByTestId('test-run-form-next-layout') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('test-run-form-next-layout'));
    await waitFor(() => expect(screen.getByText('Phase & job group designer')).toBeTruthy());
  }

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
      repairAgentEnabled: false,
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

  it('defaults repairs off and submits explicit opt-in on creation', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    const toggle = screen.getByLabelText('Enable repair agent') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    await goToAutomatedStep2();
    await goToAutomatedStep3();
    fireEvent.click(screen.getByTestId('test-run-form-submit'));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({ repairAgentEnabled: true })));
  });

  it('loads branch suggestions and defaults to the workflow branch', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Auto Run' } });

    expect(await screen.findByDisplayValue('develop')).toBeTruthy();
    await waitFor(() => expect(mockListBranches).toHaveBeenCalledWith(5, 'automation-repo'));
    expect(document.querySelector('option[value="feature/login"]')).toBeTruthy();
    await goToAutomatedStep2();
    await goToAutomatedStep3();
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      executionMode: 'automated',
      branch: 'develop',
    }));
  });

  it('resolves full-suite cases only when advancing to layout and reuses them at submit', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Full suite' } });
    await goToAutomatedStep2();
    expect(mockListAllByProject).not.toHaveBeenCalled();

    await goToAutomatedStep3();
    expect(mockListAllByProject).toHaveBeenCalledTimes(1);
    expect(mockListAllByProject).toHaveBeenCalledWith(5, { isEmbedded: false });

    fireEvent.click(screen.getByTestId('test-run-form-submit'));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      testCaseIds: [101, 102],
      scope: 'full',
    })));
    expect(mockListAllByProject).toHaveBeenCalledTimes(1);
  });

  it('accepts a manually entered branch or tag', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    fireEvent.change(screen.getByTestId('test-run-form-name'), { target: { value: 'Tag Run' } });
    const branchInput = await screen.findByTestId('test-run-form-branch');
    await waitFor(() => expect((branchInput as HTMLInputElement).value).toBe('develop'));
    fireEvent.change(branchInput, { target: { value: 'release/v2.0' } });
    await goToAutomatedStep2();
    await goToAutomatedStep3();
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      branch: 'release/v2.0',
    })));
  });

  it('submits explicit Scenario Outline row membership for an automated run', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    await goToAutomatedStep2();
    fireEvent.click(screen.getByTestId('selector-outline'));
    await waitFor(() => expect((screen.getByTestId('test-run-form-next-layout') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('test-run-form-next-layout'));
    await waitFor(() => expect(screen.getByText('Phase & job group designer')).toBeTruthy());
    fireEvent.click(screen.getByTestId('test-run-form-submit'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(5, expect.objectContaining({
      executionMode: 'automated',
      testCaseIds: [101],
      outlineSelections: [{ testCaseId: 101, rowIndexes: [0, 2] }],
    })));
  });

  it('passes retained case metadata back to the selector after revisiting the selection step', async () => {
    render(<TestRunForm {...baseProps} testCases={[]} executionMode="automated" />);
    await goToAutomatedStep2();
    expect(screen.getByTestId('selector-known-membership').textContent).toBe('[]');
    fireEvent.click(screen.getByTestId('selector-load-and-select'));
    fireEvent.click(screen.getByTestId('test-run-form-next-layout'));
    await screen.findByText('Phase & job group designer');
    expect(screen.queryByTestId('selector-known-membership')).toBeNull();
    fireEvent.click(screen.getByTestId('test-run-form-back'));
    expect((await screen.findByTestId('selector-known-membership')).textContent).toBe(JSON.stringify([{ id: 101, folderId: 1 }]));
    expect(screen.getByTestId('selector-selected-ids').textContent).toBe('101');
    expect(mockListAllByProject).not.toHaveBeenCalled();
  });

  it('keeps the phase and job group designer on step 3 only', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    await goToAutomatedStep2();
    fireEvent.click(screen.getByTestId('selector-add'));

    expect(screen.getByTestId('test-run-form-next-layout')).toBeTruthy();

    await goToAutomatedStep3();
    expect(screen.getByText('Plan key')).toBeTruthy();
    expect(screen.getByTestId('test-run-form-layout-context')).toBeTruthy();
  });

  it('does not create the run when advancing from step 2 to step 3', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    await goToAutomatedStep2();
    fireEvent.click(screen.getByTestId('selector-add'));

    await goToAutomatedStep3();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not create the run when the explorer search submits the form on step 2', async () => {
    render(<TestRunForm {...baseProps} executionMode="automated" />);
    await goToAutomatedStep2();
    fireEvent.click(screen.getByTestId('selector-add'));

    fireEvent.submit(screen.getByTestId('test-run-form'));
    expect(mockCreate).not.toHaveBeenCalled();
    expect(screen.queryByText('Phase & job group designer')).toBeNull();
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
