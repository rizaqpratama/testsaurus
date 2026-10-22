import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AutomationConfigurationPanel from './AutomationConfigurationPanel';

const { mockGetConfiguration, mockUpdateConfiguration, mockListBranches, mockGetTree, mockGetTestCaseCounts, mockListTestCases, mockGetTestCase, mockOnSaved } = vi.hoisted(() => ({
  mockGetConfiguration: vi.fn(),
  mockUpdateConfiguration: vi.fn(),
  mockListBranches: vi.fn(),
  mockGetTree: vi.fn(),
  mockGetTestCaseCounts: vi.fn(),
  mockListTestCases: vi.fn(),
  mockGetTestCase: vi.fn(),
  mockOnSaved: vi.fn(),
}));

vi.mock('@/lib/useProjectScope', () => ({ useHasScope: () => true }));
vi.mock('@/types', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/types')>();
  return {
    ...actual,
    validateExecutionLayoutAgainstSelection: () => [],
  };
});
vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    getAutomationConfiguration: mockGetConfiguration,
    updateAutomationConfiguration: mockUpdateConfiguration,
    listAutomationConfigurationBranches: mockListBranches,
  },
}));
vi.mock('@/lib/api/folders', () => ({ foldersApi: { getTree: mockGetTree, getTestCaseCounts: mockGetTestCaseCounts } }));
vi.mock('@/lib/api/test-cases', () => ({ listAllByProject: mockListTestCases, testCasesApi: { get: mockGetTestCase } }));
vi.mock('@/lib/api/github', () => ({ githubApi: { listTestDataProfiles: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <>{children}</> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));
vi.mock('@/components/ui/Select', () => ({
  Select: ({ children }: any) => <div>{children}</div>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectGroup: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children }: any) => <div>{children}</div>,
}));
vi.mock('@/components/test-cases/TestCaseSelectionExplorer', () => ({
  default: ({ knownTestCases, selected, onChange, onOutlineSelectionsChange }: any) => (
    <>
      <span data-testid="configure-known-membership">{JSON.stringify(knownTestCases?.map(({ id, folderId }: any) => ({ id, folderId })))}</span>
      <span data-testid="configure-selected-ids">{selected.join(',')}</span>
      <button type="button" data-testid="configure-membership" onClick={() => {
        onChange([11, 12]);
        onOutlineSelectionsChange({ 12: [1] });
      }}>
        add outline subset
      </button>
    </>
  ),
}));

const configuration = {
  testRunId: 5,
  version: 3,
  name: 'Automated run',
  description: null,
  testSuiteId: 2,
  testSuiteName: 'Regression',
  testSuiteWorkflowId: 7,
  workflow: { id: 7, name: 'CI', workflowFile: 'ci.yml', githubRepoName: 'repo' },
  availableWorkflows: [{ id: 7, name: 'CI', workflowFile: 'ci.yml', githubRepoName: 'repo' }],
  executionLayout: null,
  branch: 'main',
  commit: null,
  testCaseIds: [10, 11],
  outlineSelections: [],
  testCaseCount: 2,
  executableScenarioCount: 2,
  updatedAt: '2026-09-23T00:00:00.000Z',
} as any;

describe('AutomationConfigurationPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetConfiguration.mockResolvedValue({ data: configuration });
    mockUpdateConfiguration.mockResolvedValue({
      data: { ...configuration, version: 4, testCaseIds: [11, 12], outlineSelections: [{ testCaseId: 12, rowIndexes: [1] }] },
    });
    mockListBranches.mockResolvedValue({ data: [{ name: 'main' }] });
    mockGetTree.mockResolvedValue({ data: [{ id: 1, name: 'Core', children: [] }] });
    mockGetTestCaseCounts.mockResolvedValue({ data: { 1: 2 } });
    mockListTestCases.mockResolvedValue({ data: [], total: 0, complete: true });
    mockGetTestCase.mockImplementation(async (id: number) => ({ data: { id, refId: `POC-${id}`, title: `Case ${id}`, content: 'Scenario: demo', folderId: 1 } }));
    mockOnSaved.mockResolvedValue(undefined);
  });

  afterEach(cleanup);

  it('saves added and removed test cases together with outline row membership for an untriggered draft', async () => {
    render(
      <AutomationConfigurationPanel
        run={{ id: 5, projectId: 9, items: [] } as any}
        selectedExecution={{ id: 50, status: 'created', startedAt: null, githubRunId: null } as any}
        onSaved={mockOnSaved}
        onSuccess={vi.fn()}
      />,
    );

    await screen.findByText('Next execution');
    fireEvent.click(screen.getByText('Edit settings'));
    expect(await screen.findByText('Run details')).toBeTruthy();
    await waitFor(() => expect(mockGetTestCase.mock.calls.map(([id]) => id)).toEqual([10, 11]));
    expect(mockListTestCases).not.toHaveBeenCalled();
    expect(screen.getByText('GitHub execution')).toBeTruthy();
    await screen.findByTestId('configure-membership');
    expect(screen.getByTestId('configure-known-membership').textContent).toBe(JSON.stringify([
      { id: 10, folderId: 1 }, { id: 11, folderId: 1 },
    ]));
    expect(screen.getByTestId('configure-selected-ids').textContent).toBe('10,11');
    fireEvent.click(screen.getByTestId('configure-membership'));

    const changeSummary = screen.getByTestId('automation-test-case-change-summary');
    expect(changeSummary.textContent).toContain('Added1');
    expect(changeSummary.textContent).toContain('Removed1');
    expect(changeSummary.textContent).toContain('Final total2');

    fireEvent.click(screen.getByText('Save next execution'));

    await waitFor(() => expect(mockUpdateConfiguration).toHaveBeenCalledWith(5, expect.objectContaining({
      expectedVersion: 3,
      testCaseIds: [11, 12],
      outlineSelections: [{ testCaseId: 12, rowIndexes: [1] }],
    })));
    expect(mockOnSaved).toHaveBeenCalled();
  });

  it('keeps next-dispatch row membership editable after the current execution completes', async () => {
    render(
      <AutomationConfigurationPanel
        run={{ id: 5, projectId: 9, items: [] } as any}
        selectedExecution={{ id: 50, status: 'completed', startedAt: '2026-09-22T00:00:00Z', githubRunId: '123' } as any}
        onSaved={mockOnSaved}
        onSuccess={vi.fn()}
      />,
    );

    await screen.findByText('Next execution');
    fireEvent.click(screen.getByText('Edit settings'));
    fireEvent.click(await screen.findByTestId('configure-membership'));
    fireEvent.click(screen.getByText('Save next execution'));

    await waitFor(() => expect(mockUpdateConfiguration).toHaveBeenCalledWith(5, expect.objectContaining({
      outlineSelections: [{ testCaseId: 12, rowIndexes: [1] }],
    })));
  });

  it('shows execution plan preview when a run layout is configured', async () => {
    mockGetTestCase.mockImplementation(async (id: number) => ({ data: { id, refId: `POC-${id - 10}`, title: `Case ${id}`, content: 'Scenario: demo', folderId: 1 } }));
    mockGetConfiguration.mockResolvedValueOnce({
      data: {
        ...configuration,
        executionLayout: {
          planKey: 'TESTSAURUS-PLAN-POC',
          planEnv: [
            { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
            { key: 'NV_QA_TESTSAURUS_PLAN', value: '1' },
          ],
          jobs: [
            {
              name: 'P0 smoke',
              phase: 'P0',
              env: [
                { key: 'NV_SYSTEM_ID', value: 'id' },
                { key: 'NV_QA_TEST_DATA', value: 'smoke.yaml' },
              ],
              assignments: [{ testCaseId: 10 }],
            },
            {
              name: 'P2 follow-up',
              phase: 'P2',
              env: [
                { key: 'NV_SYSTEM_ID', value: 'id' },
                { key: 'NV_QA_TEST_DATA', value: 'follow.yaml' },
              ],
              assignments: [{ testCaseId: 11 }],
            },
          ],
        },
      },
    });

    render(
      <AutomationConfigurationPanel
        run={{ id: 5, projectId: 9, items: [] } as any}
        selectedExecution={{ id: 50, status: 'completed', startedAt: '2026-09-22T00:00:00Z', githubRunId: '123' } as any}
        onSaved={mockOnSaved}
        onSuccess={vi.fn()}
      />,
    );

    expect(await screen.findByTestId('execution-plan-panel')).toBeTruthy();
    expect(screen.getByTestId('execution-plan-phase-P0')).toBeTruthy();
    expect(screen.getByTestId('execution-plan-phase-P2')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getAllByText(/1 case assignment/)).toHaveLength(2);
    });
  });

  it('lists saved jobs and deep links without opening Edit settings', async () => {
    const next = { ...configuration, executionLayout: { planKey: 'nightly', planEnv: [], jobs: [
      { id: 'job:stable/alpha', name: 'Checkout', phase: 'P2', env: [{ key: 'NV_QA_TEST_DATA', value: 'demo' }], assignments: [{ testCaseId: 10 }, { testCaseId: 11, rowIndexes: [1] }] },
    ] } };
    mockGetConfiguration.mockResolvedValue({ data: next });
    render(<AutomationConfigurationPanel run={{ id: 5, projectId: 9, items: [] } as any} selectedExecution={null} onSaved={vi.fn()} onSuccess={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Checkout' })).toBeTruthy();
    expect(screen.getByText('P2 · 2 assigned test cases')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Configure job' }).getAttribute('href')).toBe('/projects/9/test-runs/5/settings/jobs/job%3Astable%2Falpha');
  });

});
