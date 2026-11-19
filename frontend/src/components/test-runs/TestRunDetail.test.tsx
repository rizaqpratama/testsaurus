import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import TestRunDetail from './TestRunDetail';
import { useHasScope } from '@/lib/useProjectScope';

const { mockAddItems, mockAddAutomationAssignments, mockUpdate, mockUpdateItem, mockUploadArtifact, mockRemoveItem, mockSyncSnapshots, mockGetAutomationConfiguration, mockUpdateAutomationConfiguration, mockListAutomationConfigurationBranches, mockAddOutlineExecutionItem, mockRemoveOutlineExecutionItem, mockListEmbedded, mockGetProjectMembers, mockPush, mockGet, mockListExecutions, mockGetExecution, mockStartExecution, mockDispatchGithub, mockRerunGithub, mockStopGithub, mockSyncGithub, navState } = vi.hoisted(() => ({
  mockAddItems: vi.fn(),
  mockAddAutomationAssignments: vi.fn(),
  mockUpdate: vi.fn(),
  mockUpdateItem: vi.fn(),
  mockUploadArtifact: vi.fn(),
  mockRemoveItem: vi.fn(),
  mockSyncSnapshots: vi.fn(),
  mockGetAutomationConfiguration: vi.fn(),
  mockUpdateAutomationConfiguration: vi.fn(),
  mockListAutomationConfigurationBranches: vi.fn(),
  mockAddOutlineExecutionItem: vi.fn(),
  mockRemoveOutlineExecutionItem: vi.fn(),
  mockListEmbedded: vi.fn(),
  mockGetProjectMembers: vi.fn(),
  mockPush: vi.fn(),
  mockGet: vi.fn(),
  mockListExecutions: vi.fn(),
  mockGetExecution: vi.fn(),
  mockStartExecution: vi.fn(),
  mockDispatchGithub: vi.fn(),
  mockRerunGithub: vi.fn(),
  mockStopGithub: vi.fn(),
  mockSyncGithub: vi.fn(),
  navState: { search: '', pathname: '/projects/7/test-runs/1' },
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    addItems: mockAddItems,
    addAutomationAssignments: mockAddAutomationAssignments,
    update: mockUpdate,
    updateItem: mockUpdateItem,
    uploadArtifact: mockUploadArtifact,
    removeItem: mockRemoveItem,
    syncSnapshots: mockSyncSnapshots,
    getAutomationConfiguration: mockGetAutomationConfiguration,
    updateAutomationConfiguration: mockUpdateAutomationConfiguration,
    listAutomationConfigurationBranches: mockListAutomationConfigurationBranches,
    addOutlineExecutionItem: mockAddOutlineExecutionItem,
    removeOutlineExecutionItem: mockRemoveOutlineExecutionItem,
    dispatchGithub: mockDispatchGithub,
    rerunGithub: mockRerunGithub,
    stopGithub: mockStopGithub,
    syncGithub: mockSyncGithub,
    get: mockGet,
    listExecutions: mockListExecutions,
    getExecution: mockGetExecution,
    startExecution: mockStartExecution,
  },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
  usePathname: () => navState.pathname,
  useSearchParams: () => new URLSearchParams(navState.search),
}));

vi.mock('@/lib/api/projects', () => ({ projectsApi: { getAutomationReportingRuns: vi.fn().mockResolvedValue({ data: [] }) } }));

vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { listEmbeddedStepSource: mockListEmbedded } }));
vi.mock('@/lib/api/users', () => ({ usersApi: { getProjectMembers: mockGetProjectMembers } }));
vi.mock('@/lib/useProjectScope', () => ({
  useHasScope: vi.fn(() => true),
}));

vi.mock('./AddTestCasesModal', () => ({
  default: ({ open, onAdd, automation }: any) => open ? <button data-testid="mock-add-modal-confirm" onClick={() => onAdd([301], automation ? 'job-a' : undefined)}>mock add</button> : null,
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, onConfirm, onCancel, title, description, loading, loadingLabel }: any) => open ? (
    <div>
      <p>{title}</p>
      <p>{description}</p>
      <button data-testid="confirm-dialog-confirm" onClick={onConfirm} disabled={loading}>
        {loading ? (loadingLabel ?? 'confirm') : 'confirm'}
      </button>
      <button onClick={onCancel} disabled={loading}>cancel</button>
    </div>
  ) : null,
}));

const emptyExecutionsPage = { data: [], meta: { page: 1, limit: 5, total: 1, pages: 1, timestamp: '' } };

function makeExecution(overrides: Record<string, unknown> = {}) {
  return {
    id: 100,
    testRunId: 1,
    executionIndex: 1,
    status: 'not_started',
    trigger: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  navState.search = '';
  navState.pathname = '/projects/7/test-runs/1';
  mockAddItems.mockResolvedValue({ data: [{ id: 2, executionStatus: 'not_executed', testCase: { folder: { name: 'Core' } } }] });
  mockUpdate.mockResolvedValue({ data: { status: 'completed', name: 'Run A' } });
  mockUpdateItem.mockResolvedValue({
    data: {
      item: { id: 10, executionStatus: 'not_executed', artifacts: [], stepStatuses: null, notes: null, assignedTo: null },
      run: { id: 1, status: 'not_started', startedAt: null, finishedAt: null, summary: { total: 1, executed: 0, byExecutionStatus: {} } },
    },
  });
  mockRemoveItem.mockResolvedValue({});
  mockSyncSnapshots.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [], currentExecutionId: 100, currentExecution: makeExecution() } });
  mockGetAutomationConfiguration.mockResolvedValue({
    data: {
      testRunId: 1,
      version: 1,
      name: 'Run A',
      description: null,
      testSuiteId: 2,
      testSuiteName: 'Regression',
      testSuiteWorkflowId: 3,
      workflow: { id: 3, name: 'E2E', githubRepoName: 'automation', workflowFile: '.github/workflows/e2e.yml' },
      availableWorkflows: [],
      executionLayout: null,
      branch: 'main',
      commit: null,
      testCaseIds: [301],
      testCaseCount: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  });
  mockListAutomationConfigurationBranches.mockResolvedValue({ data: [{ name: 'main' }] });
  mockStartExecution.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [], currentExecutionId: 101, currentExecution: makeExecution({ id: 101, executionIndex: 2 }) } });
  mockGet.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [], currentExecutionId: 100, currentExecution: makeExecution() } });
  mockListExecutions.mockResolvedValue(emptyExecutionsPage);
  mockGetExecution.mockResolvedValue({ data: makeExecution() });
  mockListEmbedded.mockResolvedValue({ data: [] });
  mockGetProjectMembers.mockResolvedValue({ data: [] });
  mockUploadArtifact.mockResolvedValue({ data: { id: 900, originalName: 'photo.png', storedName: 'uuid.png', mimeType: 'image/png', size: 4, stepIndex: null } });
  mockAddOutlineExecutionItem.mockResolvedValue({ data: { itemId: 99 } });
  mockRemoveOutlineExecutionItem.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe('TestRunDetail failure details', () => {
  it('shows the current rerun in build controls without a separate attempt log', () => {
    const run = makeRun();
    run.executionMode = 'automated';
    run.currentExecution = makeExecution({ status: 'failed', lastAcceptedGithubRunAttempt: 2, ingestHistory: [
      { id: 1, githubRunAttempt: 1, githubRunId: '900', sourceDigest: 'first-digest', createdAt: '2026-01-01T00:00:00Z' },
      { id: 2, githubRunAttempt: 2, githubRunId: '900', sourceDigest: 'second-digest', createdAt: '2026-01-02T00:00:00Z' },
    ] });
    render(<TestRunDetail run={run} />);
    expect(within(screen.getByRole('region', { name: 'Build controls' })).getByRole('status').textContent).toBe('Re-run #2 · Failed');
    expect(screen.queryByRole('region', { name: 'Workflow run attempts' })).toBeNull();
    expect(screen.queryByText(/Digest:/)).toBeNull();
  });

  it('shows persisted reference drift on the automated results page', () => {
    const run = makeRun();
    run.executionMode = 'automated';
    run.currentExecution = makeExecution({status: 'failed', ingestDiagnostics: {
      driftedRefs: ['REF#0: index_mismatch'],
      unattributedResults: [{tcRefId: 'REF#0', title: 'row', status: 'failed', reason: 'index_mismatch'}],
    }});
    render(<TestRunDetail run={run} />);
    expect(screen.getByText('Results may be incomplete')).toBeTruthy();
    expect(screen.queryByLabelText('Raw report diagnostics')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View 1 issue' }));
    expect(screen.getByLabelText('Raw report diagnostics').textContent).toContain('REF#0: failed (index_mismatch)');
  });

  it.each(['manual', 'automated'])('summarizes %s scenario failures while preserving the full diagnostics', (executionMode) => {
    const run = makeRun();
    run.executionMode = executionMode;
    const summary = 'AssertionError: Expected "Oct 08" but received "Oct 8"';
    const diagnostic = `${summary}&#10;assert actual == expected\nfixture setup\nsteps.py:145`;
    Object.assign(run.items[0], { executionStatus: 'failed', errorLog: diagnostic, errorStack: diagnostic });
    render(<TestRunDetail run={run} />);
    fireEvent.click(screen.getByTestId('expand-item-10'));

    const panel = screen.getByTestId('scenario-error-10');
    expect(within(panel).getByText(summary)).toBeTruthy();
    expect(panel.querySelectorAll('p')).toHaveLength(2);
    expect(panel.querySelector('details')?.open).toBe(false);
    expect(panel.querySelector('pre')?.textContent).toBe(diagnostic.replace('&#10;', '\n'));
    expect(mockUpdateItem).not.toHaveBeenCalled();
  });

  it('uses compact summaries for matched and unmatched imported step failures', () => {
    const run = makeRun();
    run.executionMode = 'automated';
    run.items[0].stepStatuses = [
      {
        index: 0, status: 'failed', stepKey: 'given user logs in#0',
        stepName: 'Given user logs in', stepIdentityCount: 1,
        message: 'AssertionError: matched failure\nmatched debug log',
        trace: 'AssertionError: matched failure\nmatched stack frames',
      },
      {
        index: 1, status: 'failed', stepKey: 'when missing step#0',
        stepName: 'When missing step', stepIdentityCount: 1,
        message: 'AssertionError: unmatched failure\nunmatched debug log',
        trace: 'AssertionError: unmatched failure\nunmatched stack frames',
      },
    ];
    const { container } = render(<TestRunDetail run={run} />);
    fireEvent.click(screen.getByTestId('expand-item-10'));

    expect(screen.getByText('AssertionError: matched failure')).toBeTruthy();
    const unmatchedPanel = screen.getByTestId('scenario-error-10');
    expect(within(unmatchedPanel).getByText('AssertionError: unmatched failure')).toBeTruthy();
    const traces = [...container.querySelectorAll('details')];
    expect(traces).toHaveLength(2);
    expect(traces.every((trace) => !trace.open)).toBe(true);
    expect(traces[0].querySelector('pre')?.textContent).toContain('matched debug log');
    expect(traces[0].querySelector('pre')?.textContent).toContain('matched stack frames');
    expect(traces[1].querySelector('pre')?.textContent).toContain('unmatched debug log');
    expect(traces[1].querySelector('pre')?.textContent).toContain('unmatched stack frames');
    expect((screen.getByTestId('step-status-10-0-failed') as HTMLButtonElement).disabled).toBe(true);
    expect(mockUpdateItem).not.toHaveBeenCalled();
  });
});

function makeRun() {
  return {
    id: 1,
    name: 'Run A',
    status: 'not_started',
    executionMode: 'manual',
    projectId: 7,
    currentExecutionId: 100,
    currentExecution: makeExecution(),
    items: [
      {
        id: 10,
        executionStatus: 'not_executed',
        artifacts: [],
        stepStatuses: null,
        notes: null,
        assignedTo: null,
        testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Login', refId: 'TC-1', content: 'Given user logs in' },
      },
    ],
  } as any;
}

// A run with a spread of statuses, folders and assignees to filter against.
const outlineContent = [
  'Scenario Outline: feed pets',
  'Given I feed <food>',
  'Examples:',
  '| food |',
  '| apple |',
  '| banana |',
].join('\n');

function makeManualOutlineRun() {
  const childBase = {
    artifacts: [],
    stepStatuses: null,
    notes: null,
    assignedTo: null,
    testCase: { folder: { name: 'Core' }, folderId: 1, title: 'feed pets', refId: 'FEED-1', content: outlineContent },
  };
  return {
    ...makeRun(),
    items: [
      {
        id: 20,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        executionStatus: 'not_executed',
        snapshotTitle: 'feed pets',
        snapshotSteps: { rawContent: outlineContent },
        ...childBase,
      },
      {
        id: 21,
        parentOutlineId: 20,
        outlineIdx: 0,
        tcRefId: 'FEED-1#0',
        executionStatus: 'not_executed',
        snapshotTitle: 'feed apple',
        snapshotSteps: { rawContent: 'Scenario: feed apple\nGiven I feed apple' },
        ...childBase,
      },
      {
        id: 22,
        parentOutlineId: 20,
        outlineIdx: 1,
        tcRefId: 'FEED-1#1',
        executionStatus: 'passed',
        snapshotTitle: 'feed banana',
        snapshotSteps: { rawContent: 'Scenario: feed banana\nGiven I feed banana' },
        ...childBase,
      },
    ],
  } as any;
}

function makeAutomatedOutlineRun() {
  const childBase = {
    artifacts: [],
    stepStatuses: null,
    notes: null,
    assignedTo: null,
    testCase: { folder: { name: 'Core' }, folderId: 1, title: 'feed pets', refId: 'FEED-1', content: outlineContent },
  };
  return {
    ...makeRun(),
    executionMode: 'automated',
    scopeFilter: { integrationProvider: 'github' },
    items: [
      {
        id: 20,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        executionStatus: 'not_executed',
        snapshotTitle: 'feed pets',
        snapshotSteps: { rawContent: outlineContent },
        ...childBase,
      },
      {
        id: 21,
        parentOutlineId: 20,
        outlineIdx: 0,
        tcRefId: 'FEED-1#0',
        executionStatus: 'passed',
        snapshotTitle: 'feed apple',
        snapshotSteps: { rawContent: 'Scenario: feed apple\nGiven I feed apple' },
        ...childBase,
      },
    ],
  } as any;
}

function makeMixedRun() {
  return {
    ...makeRun(),
    items: [
      {
        id: 10, executionStatus: 'passed', artifacts: [], stepStatuses: null, notes: null, assignedTo: 'ana@nv.co',
        testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Login', refId: 'TC-1', content: 'Given user logs in' },
      },
      {
        id: 11, executionStatus: 'failed', artifacts: [], stepStatuses: null, notes: null, assignedTo: 'bob@nv.co',
        testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Logout', refId: 'TC-2', content: 'Given user logs out' },
      },
      {
        id: 12, executionStatus: 'not_executed', artifacts: [], stepStatuses: null, notes: null, assignedTo: null,
        testCase: { folder: { name: 'Billing' }, folderId: 2, title: 'Invoice', refId: 'TC-3', content: 'Given an invoice' },
      },
    ],
  } as any;
}

describe('TestRunDetail attachment type guard', () => {
  function attach(file: File) {
    fireEvent.click(screen.getByTestId('expand-item-10'));
    const dropzone = screen.getByText(/Drop files here to attach/i).closest('div')!;
    fireEvent.drop(dropzone, { dataTransfer: { files: [file] } });
  }

  it('refuses a disallowed extension without calling the API', async () => {
    mockUploadArtifact.mockResolvedValue({ data: { id: 1 } });
    render(<TestRunDetail run={makeRun()} />);

    attach(new File(['<script>alert(1)</script>'], 'evil.html', { type: 'text/html' }));

    await waitFor(() => expect(screen.getByTestId('upload-error')).toBeTruthy());
    expect(screen.getByTestId('upload-error').textContent).toMatch(/not allowed/i);
    expect(mockUploadArtifact).not.toHaveBeenCalled();
  });

  it('refuses an svg, which looks like an image but is not', async () => {
    render(<TestRunDetail run={makeRun()} />);

    attach(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }));

    await waitFor(() => expect(screen.getByTestId('upload-error')).toBeTruthy());
    expect(mockUploadArtifact).not.toHaveBeenCalled();
  });

  it('refuses a file past the size cap', async () => {
    render(<TestRunDetail run={makeRun()} />);

    const big = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 });
    attach(big);

    await waitFor(() => expect(screen.getByTestId('upload-error')).toBeTruthy());
    expect(screen.getByTestId('upload-error').textContent).toMatch(/limit/i);
    expect(mockUploadArtifact).not.toHaveBeenCalled();
  });

  it('uploads an allowed type', async () => {
    mockUploadArtifact.mockResolvedValue({ data: { id: 99, originalName: 'shot.png', mimeType: 'image/png', size: 10, storedName: 'x.png' } });
    render(<TestRunDetail run={makeRun()} />);

    attach(new File(['x'], 'shot.png', { type: 'image/png' }));

    await waitFor(() => expect(mockUploadArtifact).toHaveBeenCalled());
    expect(screen.queryByTestId('upload-error')).toBeNull();
  });

  it('surfaces a server-side rejection instead of failing silently', async () => {
    mockUploadArtifact.mockRejectedValue(new Error('File type ".exe" is not allowed for test run attachments'));
    render(<TestRunDetail run={makeRun()} />);

    attach(new File(['x'], 'shot.png', { type: 'image/png' }));

    await waitFor(() => expect(screen.getByTestId('upload-error')).toBeTruthy());
    expect(screen.getByTestId('upload-error').textContent).toMatch(/not allowed/i);
  });
});

describe('TestRunDetail automated result locking', () => {
  function makeAutomatedRun() {
    return { ...makeRun(), executionMode: 'automated' } as any;
  }

  it('shows selected-case counts for a failed build even when it is the only build', () => {
    const run = makeAutomatedRun();
    run.status = 'failed';
    run.items = [
      { ...run.items[0], id: 10, executionStatus: 'passed' },
      { ...run.items[0], id: 11, executionStatus: 'not_executed' },
      { ...run.items[0], id: 12, executionStatus: 'not_executed' },
    ];
    render(<TestRunDetail run={run} />);
    expect(screen.getByTestId('build-result-summary').textContent).toContain(
      '1/3 executed · 1 passed · 0 failed · 0 skipped · 2 not executed',
    );
  });

  it('keeps automated item statuses locked without the redundant notice', () => {
    render(<TestRunDetail run={makeAutomatedRun()} />);

    expect(screen.queryByTestId('results-locked-notice')).toBeNull();
    expect(screen.queryByText(/Results on this run are reported by the automation pipeline/)).toBeNull();
    const statusTrigger = screen.getByTestId('item-status-10') as HTMLButtonElement;
    expect(statusTrigger.disabled).toBe(true);

    fireEvent.click(statusTrigger);
    expect(screen.queryByRole('button', { name: /^Passed$/i })).toBeNull();
    expect(mockUpdateItem).not.toHaveBeenCalled();
  });

  it('uses the next-execution panel instead of direct automated membership controls', async () => {
    render(<TestRunDetail run={makeAutomatedRun()} />);
    expect(screen.queryByTitle('Remove from run')).toBeNull();
  });

  it('offers + Add test cases on automated runs only with write scope', () => {
    const { unmount } = render(<TestRunDetail run={makeAutomatedRun()} />);
    expect(screen.getByTestId('add-test-cases-btn')).toBeTruthy();
    unmount();

    vi.mocked(useHasScope).mockReturnValue(false);
    try {
      render(<TestRunDetail run={makeAutomatedRun()} />);
      expect(screen.queryByTestId('add-test-cases-btn')).toBeNull();
    } finally {
      vi.mocked(useHasScope).mockReturnValue(true);
    }
  });

  it('adds cases to the chosen job of the next build without touching the build rows', async () => {
    const configuration = { version: 4, testCaseIds: [1], testCaseFolderIds: {}, executionLayout: { planKey: 'p', planEnv: [], jobs: [{ id: 'job-a', name: 'API', phase: 'P2', env: [], assignments: [] }] } };
    mockGetAutomationConfiguration.mockResolvedValue({ data: configuration });
    mockAddAutomationAssignments.mockResolvedValue({ data: { ...configuration, version: 5 } });
    const run = makeAutomatedRun();
    render(<TestRunDetail run={run} />);

    fireEvent.click(screen.getByTestId('add-test-cases-btn'));
    fireEvent.click(await screen.findByTestId('mock-add-modal-confirm'));

    await waitFor(() => expect(mockAddAutomationAssignments).toHaveBeenCalledWith(1, {
      jobId: 'job-a',
      refs: [{ testCaseId: 301 }],
      expectedVersion: 4,
    }));
    expect(mockAddItems).not.toHaveBeenCalled();
    expect(await screen.findByText('Added 1 test case to API. They run in the next build.')).toBeTruthy();
  });

  it('shows next execution on the settings tab', async () => {
    navState.pathname = '/projects/7/test-runs/1/settings';
    render(<TestRunDetail run={makeAutomatedRun()} />);
    expect(await screen.findByTestId('automation-configuration-panel')).toBeTruthy();
    expect(screen.getByText('Regression')).toBeTruthy();
    expect(screen.getByText('E2E')).toBeTruthy();
  });

  it('keeps plan configuration and integration metadata off the results tab', () => {
    const run = {
      ...makeRun(),
      executionMode: 'automated',
      testSuiteWorkflowId: 3,
      currentExecution: makeExecution({
        executionIndex: 2,
        jobPlanKey: 'TESTSAURUS-PLAN-POC',
        executionPlan: {
          planKey: 'TESTSAURUS-PLAN-POC',
          branchName: 'main',
          requestedBranch: 'main',
          phased: true,
          phases: [
            { phase: 'P0', jobs: [{ name: 'P0 smoke', phase: 'P0', tags: 'POC-1', automationMode: 'api' }] },
            { phase: 'P2', jobs: [{ name: 'P2 follow-up', phase: 'P2', tags: 'POC-3', automationMode: 'api' }] },
          ],
        },
      }),
    } as any;

    render(<TestRunDetail run={run} />);

    expect(screen.queryByTestId('execution-plan-panel')).toBeNull();
    expect(screen.queryByText('Integration: GitHub')).toBeNull();
    expect(screen.getByRole('region', { name: 'Build controls' })).toBeTruthy();
  });

  it('disables the per-step pass/fail/skip buttons on an automated run', () => {
    render(<TestRunDetail run={makeAutomatedRun()} />);

    fireEvent.click(screen.getByTestId('expand-item-10'));
    // The status dropdown carries the same title, so exclude it — this asserts
    // on the per-step ✓/✗/→ buttons specifically.
    const stepButtons = screen
      .getAllByTitle(/reported by the automation pipeline/i)
      .filter((el) => el.getAttribute('data-testid') !== 'item-status-10');
    expect(stepButtons.length).toBeGreaterThan(0);
    stepButtons.forEach((btn) => expect((btn as HTMLButtonElement).disabled).toBe(true));

    fireEvent.click(stepButtons[0]);
    expect(mockUpdateItem).not.toHaveBeenCalled();
  });

  it.each([
    ['JSONB array', [
      { index: 0, status: 'passed' },
      { index: 1, status: 'failed' },
      { index: 2, status: 'skipped' },
    ]],
    ['legacy JSON string', JSON.stringify([
      { index: 0, status: 'passed' },
      { index: 1, status: 'failed' },
      { index: 2, status: 'skipped' },
    ])],
  ])('renders imported step outcomes from %s', (_shape, stepStatuses) => {
    const run = {
      ...makeAutomatedRun(),
      items: [{
        ...makeRun().items[0],
        executionStatus: 'failed',
        stepStatuses,
        testCase: {
          folder: { name: 'Core' },
          folderId: 1,
          title: 'Login',
          refId: 'TC-1',
          projectId: 7,
          id: 1,
          content: 'Given user logs in\nWhen user waits\nThen user sees home',
        },
      }],
    } as any;
    render(<TestRunDetail run={run} />);

    fireEvent.click(screen.getByTestId('expand-item-10'));

    const passed = screen.getByTestId('step-status-10-0-passed') as HTMLButtonElement;
    const failed = screen.getByTestId('step-status-10-1-failed') as HTMLButtonElement;
    const skipped = screen.getByTestId('step-status-10-2-skipped') as HTMLButtonElement;
    expect(passed.className).toContain('text-[var(--success-ink)]');
    expect(failed.className).toContain('text-[var(--destructive)]');
    expect(skipped.className).toContain('text-[var(--gold)]');
    expect([passed, failed, skipped].every((button) => button.disabled)).toBe(true);
  });

  it('leaves the result controls enabled and the notice hidden on a manual run', () => {
    render(<TestRunDetail run={makeRun()} />);

    expect(screen.queryByTestId('results-locked-notice')).toBeNull();
    const statusTrigger = screen.getByTestId('item-status-10') as HTMLButtonElement;
    expect(statusTrigger.disabled).toBe(false);
  });

  it('keeps the run status editable for manual runs and read-only for automated runs', () => {
    const { unmount } = render(<TestRunDetail run={makeRun()} />);
    expect((screen.getByTestId('run-status') as HTMLButtonElement).disabled).toBe(false);

    unmount();
    render(<TestRunDetail run={makeAutomatedRun()} />);
    const automatedStatus = screen.getByTestId('run-status');
    expect(automatedStatus.tagName).toBe('SPAN');
    expect(automatedStatus.getAttribute('role')).toBe('status');
  });
});

describe('TestRunDetail filters', () => {
  it('filters by status when a count pill is clicked, and restores on a second click', () => {
    render(<TestRunDetail run={makeMixedRun()} />);
    expect(screen.getByText('Invoice')).toBeTruthy();

    fireEvent.click(screen.getByTestId('status-filter-failed'));
    expect(screen.getByText('Logout')).toBeTruthy();
    expect(screen.queryByText('Login')).toBeNull();
    expect(screen.queryByText('Invoice')).toBeNull();
    // The empty folder disappears with its items.
    expect(screen.queryByText('Billing')).toBeNull();
    expect(screen.getByTestId('filter-result-count').textContent).toBe('1 of 3 test cases');

    fireEvent.click(screen.getByTestId('status-filter-failed'));
    expect(screen.getByText('Invoice')).toBeTruthy();
  });

  it('unions multiple selected statuses', () => {
    render(<TestRunDetail run={makeMixedRun()} />);
    fireEvent.click(screen.getByTestId('status-filter-failed'));
    fireEvent.click(screen.getByTestId('status-filter-passed'));

    expect(screen.getByText('Login')).toBeTruthy();
    expect(screen.getByText('Logout')).toBeTruthy();
    expect(screen.queryByText('Invoice')).toBeNull();
  });

  it('searches title and ref ID case-insensitively', () => {
    render(<TestRunDetail run={makeMixedRun()} />);

    fireEvent.change(screen.getByTestId('result-search'), { target: { value: 'invo' } });
    expect(screen.getByText('Invoice')).toBeTruthy();
    expect(screen.queryByText('Login')).toBeNull();

    fireEvent.change(screen.getByTestId('result-search'), { target: { value: 'tc-2' } });
    expect(screen.getByText('Logout')).toBeTruthy();
    expect(screen.queryByText('Invoice')).toBeNull();
  });

  it('filters by assignee and by unassigned', () => {
    render(<TestRunDetail run={makeMixedRun()} />);

    fireEvent.change(screen.getByTestId('result-assignee-filter'), { target: { value: 'ana@nv.co' } });
    expect(screen.getByText('Login')).toBeTruthy();
    expect(screen.queryByText('Logout')).toBeNull();

    fireEvent.change(screen.getByTestId('result-assignee-filter'), { target: { value: '__unassigned__' } });
    expect(screen.getByText('Invoice')).toBeTruthy();
    expect(screen.queryByText('Login')).toBeNull();
  });

  it('combines filters with AND and clears them all', () => {
    render(<TestRunDetail run={makeMixedRun()} />);
    fireEvent.click(screen.getByTestId('status-filter-passed'));
    fireEvent.change(screen.getByTestId('result-search'), { target: { value: 'logout' } });

    // Passed AND "logout" matches nothing — the two items are different rows.
    expect(screen.getByTestId('no-filter-matches')).toBeTruthy();

    fireEvent.click(screen.getByTestId('clear-filters-btn'));
    expect(screen.getByText('Login')).toBeTruthy();
    expect(screen.getByText('Logout')).toBeTruthy();
    expect(screen.getByText('Invoice')).toBeTruthy();
    expect(screen.queryByTestId('filter-result-count')).toBeNull();
  });

  it('resets filters when another build tab is selected', async () => {
    const other = makeExecution({ id: 200, executionIndex: 2, status: 'failed' });
    mockListExecutions.mockResolvedValue({
      data: [other, makeExecution()],
      meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' },
    });
    render(<TestRunDetail run={makeMixedRun()} />);

    fireEvent.click(screen.getByTestId('status-filter-failed'));
    fireEvent.change(screen.getByTestId('result-search'), { target: { value: 'log' } });
    expect(screen.getByTestId('filter-result-count')).toBeTruthy();

    // A pill selected on this build could hide everything on the next one.
    fireEvent.click(await screen.findByRole('tab', { name: /Execution #2/ }));

    expect(screen.queryByTestId('filter-result-count')).toBeNull();
    expect((screen.getByTestId('result-search') as HTMLInputElement).value).toBe('');
    expect(screen.getByTestId('status-filter-failed').getAttribute('aria-pressed')).toBe('false');
  });

  it('offers no assignee filter when nobody is assigned', () => {
    render(<TestRunDetail run={makeRun()} />);
    expect(screen.queryByTestId('result-assignee-filter')).toBeNull();
  });
});

describe('TestRunDetail', () => {
  it('renders results and grouped folder heading without the redundant executed summary', () => {
    render(<TestRunDetail run={makeRun()} />);
    expect(screen.getByText('Run A')).toBeTruthy();
    expect(screen.getByText('Core')).toBeTruthy();
    expect(screen.queryByText(/\/1 executed/)).toBeNull();
  });

  it('shows the complete tcRefId for a Scenario Outline child item', () => {
    const run = makeManualOutlineRun();
    run.items[1] = {
      ...run.items[1],
      tcRefId: 'POC-16#0',
      snapshotTitle: 'Login as admin',
    };

    render(<TestRunDetail run={run} />);

    expect(screen.getByText('POC-16#0')).toBeTruthy();
  });

  it('opens add modal and adds items', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTestId('add-test-cases-btn'));
    fireEvent.click(await screen.findByTestId('mock-add-modal-confirm'));
    await waitFor(() => expect(mockAddItems).toHaveBeenCalledWith(1, [301], 100));
  });

  it('does not duplicate rows when the server reports nothing new', async () => {
    mockAddItems.mockResolvedValue({ data: [] });
    render(<TestRunDetail run={makeRun()} />);
    const before = screen.getAllByText('TC-1').length;

    fireEvent.click(screen.getByTestId('add-test-cases-btn'));
    fireEvent.click(await screen.findByTestId('mock-add-modal-confirm'));

    expect(await screen.findByText('Selected test cases are already in this run')).toBeTruthy();
    expect(screen.getAllByText('TC-1').length).toBe(before);
  });

  it('merges by id when the response repeats existing rows', async () => {
    const run = makeRun();
    mockAddItems.mockResolvedValue({ data: [run.items[0]] });
    render(<TestRunDetail run={run} />);
    const before = screen.getAllByText('TC-1').length;

    fireEvent.click(screen.getByTestId('add-test-cases-btn'));
    fireEvent.click(await screen.findByTestId('mock-add-modal-confirm'));

    await waitFor(() => expect(mockAddItems).toHaveBeenCalled());
    expect(screen.getAllByText('TC-1').length).toBe(before);
  });

  it('sync snapshots opens confirm and executes', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync All'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockSyncSnapshots).toHaveBeenCalledWith(1, 'all', 100));
  });

  it('sync not executed only opens confirm and executes', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync Not Executed Only'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockSyncSnapshots).toHaveBeenCalledWith(1, 'not_executed_only', 100));
  });

  it('keeps GitHub build actions available without the integration badge', () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'github' } } as any;
    render(<TestRunDetail run={automated} />);
    expect(screen.queryByText('Integration: GitHub')).toBeNull();
    expect(screen.getByRole('button', { name: 'Trigger GitHub Build' })).toBeTruthy();
  });

  it.each([
    [3, 2, true],
    [3, 3, false],
  ])('stale build indicator: settings v%i vs build v%i shown=%s', async (settingsVersion, buildVersion, shown) => {
    mockGetAutomationConfiguration.mockResolvedValue({ data: { testCaseIds: [], outlineSelections: [], version: settingsVersion } });
    const automated = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      currentExecution: { ...makeRun().currentExecution, id: 100, configurationVersion: buildVersion },
    } as any;
    render(<TestRunDetail run={automated} />);

    if (shown) {
      expect(await screen.findByTestId('stale-build-indicator')).toBeTruthy();
    } else {
      await waitFor(() => expect(mockGetAutomationConfiguration).toHaveBeenCalled());
      expect(screen.queryByTestId('stale-build-indicator')).toBeNull();
    }
  });

  it('shows Results and Settings tabs on automated runs', () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'github' } } as any;
    render(<TestRunDetail run={automated} />);

    expect(screen.getByTestId('test-run-tab-results')).toBeTruthy();
    expect(screen.getByTestId('test-run-tab-settings')).toBeTruthy();
    expect(screen.queryByTestId('github-schedule-open-btn')).toBeNull();
    expect(screen.queryByTestId('github-schedule-chip')).toBeNull();
  });

  it('hides Settings tab on manual runs', () => {
    render(<TestRunDetail run={makeRun()} />);
    expect(screen.getByTestId('test-run-page-tabs')).toBeTruthy();
    expect(screen.getByTestId('test-run-tab-review')).toBeTruthy();
    expect(screen.queryByTestId('test-run-tab-settings')).toBeNull();
  });

  it('does not mount settings panels on the results tab', () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'github' } } as any;
    render(<TestRunDetail run={automated} />);
    expect(screen.queryByTestId('github-dispatch-schedule-panel')).toBeNull();
    expect(screen.queryByTestId('automation-configuration-panel')).toBeNull();
  });

  it.each(['manual', 'automated'])('does not render results, measurement, or build/settings controls on the %s review route', (executionMode) => {
    navState.pathname = '/projects/7/test-runs/1/review';
    render(<TestRunDetail run={{ ...makeRun(), executionMode, scopeFilter: { integrationProvider: 'github' } } as any} />);
    expect(screen.queryByTestId('result-filters')).toBeNull();
    expect(screen.queryByTestId('automation-configuration-panel')).toBeNull();
    expect(screen.queryByTestId('github-dispatch-schedule-panel')).toBeNull();
    expect(screen.queryByText('Sync All')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Build controls' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Is measured' })).toBeNull();
    expect(screen.getByTestId('test-run-tab-review').getAttribute('aria-current')).toBe('page');
  });

  it('renders next execution and schedule on the settings route', async () => {
    navState.pathname = '/projects/7/test-runs/1/settings';
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'github' } } as any;
    render(<TestRunDetail run={automated} />);

    expect(await screen.findByTestId('github-dispatch-schedule-panel')).toBeTruthy();
    expect(screen.getByTestId('automation-configuration-panel')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'GitHub build actions' })).toBeTruthy();
    expect(screen.queryByTestId('result-filters')).toBeNull();
    const controls = within(screen.getByRole('region', { name: 'Build controls' }));
    expect(controls.getAllByRole('button')).toHaveLength(1);
    expect(controls.getByRole('button', { name: 'Trigger GitHub Build' })).toBeTruthy();
    expect(controls.queryByTestId('execution-badge')).toBeNull();
    expect(controls.queryByRole('status')).toBeNull();
    expect(controls.getByTestId('settings-results-link').getAttribute('href')).toBe('/projects/7/test-runs/1');
  });

  it('github dispatch opens a new execution and swaps to it', async () => {
    mockDispatchGithub.mockResolvedValue({
      data: {
        id: 1,
        name: 'Run A',
        status: 'pending',
        executionMode: 'automated',
        projectId: 7,
        items: [],
        currentExecutionId: 101,
        currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'pending', trigger: 'github' }),
      },
    });
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'github' } } as any;
    render(<TestRunDetail run={automated} />);

    fireEvent.click(screen.getByText('Trigger GitHub Build'));

    await waitFor(() => expect(mockDispatchGithub).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Build #2'));
  });

  it('hides the rerun button until the first build has been dispatched', async () => {
    // A newly created automated run: execution #1 exists but never ran, and the
    // backend dispatches into it rather than opening #2 — nothing to re-run.
    const fresh = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      status: 'created',
      currentExecutionId: 100,
      currentExecution: makeExecution({ id: 100, executionIndex: 1, status: 'created' }),
    } as any;
    render(<TestRunDetail run={fresh} />);

    expect(screen.getByTestId('github-dispatch-btn')).toBeTruthy();
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();

    // A dispatched build offers rerun only when it has failing scenarios.
    cleanup();
    render(
      <TestRunDetail
        run={{
          ...fresh,
          items: makeRun().items.map((item: { executionStatus: string }) => ({ ...item, executionStatus: 'failed' })),
          currentExecution: makeExecution({
            id: 100,
            executionIndex: 1,
            status: 'failed',
            startedAt: '2026-01-01T00:00:00.000Z',
            githubRunId: '900',
          }),
        }}
      />,
    );
    expect(screen.getByTestId('github-rerun-btn')).toBeTruthy();
  });

  it('does not offer failed-only rerun for a historical execution', async () => {
    // Execution #3 is selected from history while #5 is the current build.
    navState.search = 'build=3';
    const selected = makeExecution({ id: 100, executionIndex: 3, status: 'failed' });
    mockListExecutions.mockResolvedValue({ data: [selected], meta: { page: 1, limit: 5, total: 5, pages: 1, timestamp: '' } });
    mockGetExecution.mockResolvedValue({ data: selected });
    mockRerunGithub.mockResolvedValue({
      data: {
        id: 1,
        name: 'Run A',
        status: 'not_started',
        executionMode: 'automated',
        projectId: 7,
        items: [],
        currentExecutionId: 500,
        currentExecution: makeExecution({ id: 100, executionIndex: 3, status: 'pending', trigger: 'github' }),
      },
    });
    const automated = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      currentExecutionId: 500,
      currentExecution: makeExecution({ id: 500, executionIndex: 5 }),
    } as any;
    render(<TestRunDetail run={automated} />);

    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Build #3'));
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    expect(mockRerunGithub).not.toHaveBeenCalled();
    expect(mockDispatchGithub).not.toHaveBeenCalled();
    expect(mockStartExecution).not.toHaveBeenCalled();
  });

  it('shows progress in the status pill and links the workflow once correlation lands', async () => {
    const pending = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      status: 'pending',
      currentExecutionId: 101,
      currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'pending' }),
    } as any;
    render(<TestRunDetail run={pending} />);

    const status = screen.getByTestId('run-status');
    expect(status.textContent).toBe('Waiting for GitHub results');
    expect(status.title).toContain('This page refreshes automatically.');
    expect(screen.queryByTestId('build-in-flight-banner')).toBeNull();
    expect(screen.queryByRole('link', { name: 'View workflow run' })).toBeNull();

    // Correlation lands on a later poll — the component seeds from the prop on
    // mount, so re-render fresh rather than rerender().
    cleanup();
    render(
      <TestRunDetail
        run={{
          ...pending,
          currentExecution: makeExecution({
            id: 101,
            executionIndex: 2,
            status: 'pending',
            githubWorkflowUrl: 'https://github.com/ninja-van/repo/actions/runs/42',
          }),
        }}
      />,
    );

    const link = await screen.findByRole('link', { name: 'View workflow run' });
    expect(link.getAttribute('href')).toBe('https://github.com/ninja-van/repo/actions/runs/42');
    const controls = screen.getByRole('region', { name: 'Build controls' });
    const statusRow = screen.getByTestId('build-status-row');
    expect(statusRow.className).toContain('flex-wrap');
    expect(statusRow.className).not.toContain('overflow-x-auto');
    expect(statusRow.contains(screen.getByTestId('execution-badge'))).toBe(true);
    expect(statusRow.contains(screen.getByTestId('run-status'))).toBe(true);
    expect(statusRow.contains(link)).toBe(true);
    expect(controls.contains(link)).toBe(true);
    expect(screen.getByTestId('run-status').textContent).toBe('Running on GitHub');
    expect(screen.queryByTestId('github-dispatch-btn')).toBeNull();
    expect(screen.queryByTestId('active-build-feedback')).toBeNull();
    expect((screen.getByTestId('github-stop-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('stops the linked GitHub build from the results view', async () => {
    mockStopGithub.mockResolvedValue({
      data: {
        id: 1,
        name: 'Run A',
        status: 'stopping',
        executionMode: 'automated',
        scopeFilter: { integrationProvider: 'github' },
        projectId: 7,
        items: [],
        currentExecutionId: 101,
        currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'stopping', githubRunId: '42' }),
      },
    });
    render(
      <TestRunDetail
        run={{
          ...makeRun(),
          executionMode: 'automated',
          scopeFilter: { integrationProvider: 'github' },
          status: 'running',
          currentExecutionId: 101,
          currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'running', githubRunId: '42' }),
        } as any}
      />,
    );

    const star = screen.getByRole('button', { name: 'Is measured' });
    const heading = screen.getByRole('heading', { name: 'Run A' });
    expect(star.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByTestId('github-stop-btn'));
    fireEvent.click(screen.getByTestId('github-stop-btn'));
    await waitFor(() => expect(mockStopGithub).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('run-status').textContent).toContain('Stopping'));
    fireEvent.click(screen.getByTestId('github-stop-btn'));
    expect(mockStopGithub).toHaveBeenCalledTimes(1);
  });

  it('disables trigger while viewing history if the current build is still active', async () => {
    navState.search = 'build=3';
    const selected = makeExecution({
      id: 100,
      executionIndex: 3,
      status: 'completed',
      startedAt: '2026-01-01T00:00:00.000Z',
      githubRunId: '900',
    });
    mockListExecutions.mockResolvedValue({ data: [selected], meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' } });
    mockGetExecution.mockResolvedValue({ data: selected });
    const automated = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      status: 'running',
      currentExecutionId: 500,
      currentExecution: makeExecution({ id: 500, executionIndex: 5, status: 'running' }),
    } as any;
    render(<TestRunDetail run={automated} />);

    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Build #3'));
    expect(screen.queryByTestId('github-dispatch-btn')).toBeNull();
    expect(screen.queryByTestId('active-build-feedback')).toBeNull();
    expect((screen.getByTestId('github-stop-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('github-rerun-btn')).toBeNull();
    expect(mockDispatchGithub).not.toHaveBeenCalled();
  });

  it('submits the re-run dialog once and keeps it open until GitHub accepts', async () => {
    let resolveRerun: (value: unknown) => void = () => {};
    mockRerunGithub.mockImplementation(() => new Promise((resolve) => { resolveRerun = resolve; }));
    const automated = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      status: 'failed',
      items: makeRun().items.map((item: { executionStatus: string }) => ({ ...item, executionStatus: 'failed' })),
      currentExecution: makeExecution({
        id: 100,
        executionIndex: 1,
        status: 'failed',
        startedAt: '2026-01-01T00:00:00.000Z',
        githubRunId: '900',
        commit: 'abc',
      }),
    } as any;
    render(<TestRunDetail run={automated} />);

    fireEvent.click(screen.getByTestId('github-rerun-btn'));
    const confirm = screen.getByTestId('confirm-dialog-confirm');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(mockRerunGithub).toHaveBeenCalledTimes(1);
    await waitFor(() => expect((screen.getByTestId('confirm-dialog-confirm') as HTMLButtonElement).disabled).toBe(true));
    expect(screen.getByTestId('confirm-dialog-confirm').textContent).toContain('Re-running...');

    resolveRerun({
      data: {
        id: 1,
        name: 'Run A',
        status: 'running',
        executionMode: 'automated',
        projectId: 7,
        items: automated.items,
        currentExecutionId: 100,
        currentExecution: makeExecution({ id: 100, executionIndex: 1, status: 'running', githubRunId: '900' }),
      },
    });
    await waitFor(() => expect(screen.queryByTestId('confirm-dialog-confirm')).toBeNull());
  });

  it('leaves no empty banner or plan space for a finished build', async () => {
    const finished = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      status: 'completed',
      currentExecutionId: 101,
      currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'completed' }),
    } as any;
    render(<TestRunDetail run={finished} />);

    expect(screen.queryByTestId('build-in-flight-banner')).toBeNull();
    expect(screen.queryByTestId('build-in-flight-slot')).toBeNull();
    expect(screen.getByTestId('execution-badge').textContent).toContain('Build #2');
  });

  it('treats the execution status as authoritative when run.status lags behind', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockSyncGithub.mockResolvedValue({
        data: {
          id: 1, name: 'Run A', status: 'created', executionMode: 'automated', projectId: 7, items: [],
          currentExecutionId: 101,
          currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'completed' }),
        },
      });
      // Exactly what the API returns for run 56: run row still 'created' while
      // the execution it points at is already 'pending'.
      const lagging = {
        ...makeRun(),
        executionMode: 'automated',
        scopeFilter: { integrationProvider: 'github' },
        status: 'created',
        currentExecutionId: 101,
        currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'pending' }),
      } as any;
      render(<TestRunDetail run={lagging} />);

      expect(screen.getByTestId('run-status').textContent).toBe('Waiting for GitHub results');
      await vi.advanceTimersByTimeAsync(30_000);
      await waitFor(() => expect(mockSyncGithub).toHaveBeenCalledWith(1));
      expect(mockGet).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides the in-flight banner once the build settles', () => {
    const done = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      status: 'completed',
      currentExecutionId: 101,
      currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'completed' }),
    } as any;
    render(<TestRunDetail run={done} />);
    expect(screen.queryByTestId('build-in-flight-banner')).toBeNull();
  });

  it('polls while a build is in flight so the new execution tab appears without a reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockSyncGithub.mockResolvedValue({
        data: {
          id: 1,
          name: 'Run A',
          status: 'completed',
          executionMode: 'automated',
          scopeFilter: { integrationProvider: 'github' },
          projectId: 7,
          items: [],
          currentExecutionId: 101,
          currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'completed' }),
        },
      });
      const dispatched = {
        ...makeRun(),
        executionMode: 'automated',
        scopeFilter: { integrationProvider: 'github' },
        status: 'pending',
        currentExecutionId: 101,
        currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'pending' }),
      } as any;
      render(<TestRunDetail run={dispatched} />);

      expect(mockSyncGithub).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      await waitFor(() => expect(mockSyncGithub).toHaveBeenCalledWith(1));

      expect(screen.queryByTestId('build-in-flight-banner')).toBeNull();
      expect(screen.queryByTestId('build-in-flight-slot')).toBeNull();
      expect(screen.getByTestId('run-status').textContent).toBe('Completed');
      expect(screen.getByTestId('execution-badge').textContent).toContain('Build #2');

      // Settled build → polling stops.
      const callsAfterSettle = mockSyncGithub.mock.calls.length;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(mockSyncGithub.mock.calls.length).toBe(callsAfterSettle);
      expect(mockGet).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('checks a stopping build again within a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockSyncGithub.mockResolvedValue({
        data: {
          id: 1, name: 'Run A', status: 'cancelled', executionMode: 'automated', projectId: 7, items: [],
          currentExecutionId: 101,
          currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'cancelled', githubRunId: '42' }),
        },
      });
      render(
        <TestRunDetail
          run={{
            ...makeRun(),
            executionMode: 'automated',
            scopeFilter: { integrationProvider: 'github' },
            status: 'stopping',
            currentExecutionId: 101,
            currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'stopping', githubRunId: '42' }),
          } as any}
        />,
      );

      expect(mockSyncGithub).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(3_000);
      await waitFor(() => expect(mockSyncGithub).toHaveBeenCalledWith(1));
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not poll a manual run', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<TestRunDetail run={{ ...makeRun(), status: 'pending' } as any} />);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(mockGet).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('loads a historical build from the ?build= param and marks it as history', async () => {
    navState.search = 'build=1';
    const run = { ...makeRun(), currentExecutionId: 101, currentExecution: makeExecution({ id: 101, executionIndex: 2 }) } as any;
    mockListExecutions.mockResolvedValue({ data: [makeExecution({ id: 100, executionIndex: 1, status: 'failed' })], meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' } });
    mockGetExecution.mockResolvedValue({
      data: makeExecution({
        id: 100,
        executionIndex: 1,
        status: 'failed',
        items: [{
          id: 8,
          executionStatus: 'failed',
          artifacts: [],
          stepStatuses: null,
          notes: null,
          assignedTo: null,
          snapshotTitle: 'Old login scenario',
          testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Login', refId: 'TC-1', content: 'Given user logs in' },
        }],
      }),
    });

    render(<TestRunDetail run={run} />);

    await waitFor(() => expect(mockGetExecution).toHaveBeenCalledWith(1, 100));
    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Execution #1 (history)'));
    expect(screen.getByText('Old login scenario')).toBeTruthy();
  });

  it('removes test case item after confirmation', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTitle('Remove from run'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockRemoveItem).toHaveBeenCalledWith(10));
  });

  it('does not remove item when delete confirmation is cancelled', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTitle('Remove from run'));
    fireEvent.click(await screen.findByText('cancel'));
    expect(mockRemoveItem).not.toHaveBeenCalled();
  });

  it('does not sync snapshots when confirmation is cancelled', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync All'));
    fireEvent.click(await screen.findByText('cancel'));
    expect(mockSyncSnapshots).not.toHaveBeenCalled();
  });

  it('rejects an .html artifact upload without calling the API, and shows an inline error', async () => {
    const { container } = render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTitle('Upload artifact'));
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['<script>alert(1)</script>'], 'poc.html', { type: 'text/html' });

    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(mockUploadArtifact).not.toHaveBeenCalled();
    expect((await screen.findByTestId('upload-error')).textContent).toMatch(/not allowed/i);
  });

  // Issue #96: the API now requires a bearer token and project membership for
  // artifacts, and neither can travel on an <img src> or an <a download>. The
  // same-origin proxy route carries the session cookie instead, so these must
  // never point straight at the API again.
  it('points artifact links at the same-origin proxy, not the API', async () => {
    const run = makeRun() as any;
    run.items[0].artifacts = [
      { id: 1, originalName: 'screenshot.png', storedName: 'artifacts/abc-123.png', mimeType: 'image/png', size: 2048, stepIndex: null },
    ];

    const { container } = render(<TestRunDetail run={run} />);
    fireEvent.click(screen.getByTitle('Upload artifact')); // expands the item

    const img = await waitFor(() =>
      container.querySelector('img[alt="screenshot.png"]') as HTMLImageElement,
    );
    expect(img.getAttribute('src')).toBe('/api/artifacts/artifacts/abc-123.png');
  });

  it('uploads an allowed .png artifact', async () => {
    const { container } = render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTitle('Upload artifact'));
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['fake'], 'photo.png', { type: 'image/png' });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(mockUploadArtifact).toHaveBeenCalledWith(10, file, undefined));
  });
});

describe('TestRunDetail outline rows', () => {
  it('renders one parent header and every manual child row', () => {
    render(<TestRunDetail run={makeManualOutlineRun()} />);

    expect(screen.getByTestId('outline-group-20')).toBeTruthy();
    expect(screen.getByText('feed apple')).toBeTruthy();
    expect(screen.getByText('feed banana')).toBeTruthy();
    expect(screen.queryByTestId('expand-item-20')).toBeNull();
  });

  it('renders only existing automated child rows', () => {
    render(<TestRunDetail run={makeAutomatedOutlineRun()} />);

    expect(screen.getByText('feed apple')).toBeTruthy();
    expect(screen.queryByText('feed banana')).toBeNull();
  });

  it('updates child status through the child item id', async () => {
    mockUpdateItem.mockResolvedValue({
      data: {
        item: { id: 21, executionStatus: 'passed', artifacts: [], stepStatuses: null, notes: null, assignedTo: null, parentOutlineId: 20 },
        run: { id: 1, status: 'in_progress', startedAt: null, finishedAt: null, summary: { total: 2, executed: 1, byExecutionStatus: {} } },
      },
    });
    render(<TestRunDetail run={makeManualOutlineRun()} />);

    const trigger = screen.getByTestId('item-status-21');
    fireEvent.click(trigger);
    const menu = trigger.parentElement?.querySelector('.absolute');
    expect(menu).toBeTruthy();
    fireEvent.click(within(menu as HTMLElement).getByText('Passed'));

    await waitFor(() => expect(mockUpdateItem).toHaveBeenCalledWith(1, 21, { executionStatus: 'passed' }));
  });

  it('uploads artifacts against the child item id', async () => {
    const run = makeManualOutlineRun();
    const { container } = render(<TestRunDetail run={run} />);
    const uploadButtons = screen.getAllByTitle('Upload artifact');
    fireEvent.click(uploadButtons[0]);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['fake'], 'photo.png', { type: 'image/png' });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(mockUploadArtifact).toHaveBeenCalledWith(21, file, undefined));
  });
});

// Superseded by next-dispatch row selection in AutomationConfigurationPanel.test.tsx.
// These issue #118 expectations target the removed current-execution membership panel.
describe.skip('AutomationConfigurationPanel current-execution outline membership', () => {
  beforeEach(() => {
    navState.pathname = '/projects/7/test-runs/1/settings';
  });

  it('shows every compiled row on the settings panel and toggles membership without saving configuration', async () => {
    mockGet.mockResolvedValue({ data: makeAutomatedOutlineRun() });
    render(<TestRunDetail run={makeAutomatedOutlineRun()} />);

    expect(await screen.findByTestId('outline-membership-panel')).toBeTruthy();
    expect(screen.getByTestId('outline-row-0')).toBeTruthy();
    expect(screen.getByTestId('outline-row-1')).toBeTruthy();
    expect(screen.getByTestId('remove-row-0')).toBeTruthy();
    expect(screen.getByTestId('add-row-1')).toBeTruthy();

    fireEvent.click(screen.getByTestId('add-row-1'));
    await waitFor(() => expect(mockAddOutlineExecutionItem).toHaveBeenCalledWith(1, 100, 'FEED-1#1'));
    expect(mockUpdateAutomationConfiguration).not.toHaveBeenCalled();
  });

  it('removes an included row through the membership API', async () => {
    mockGet.mockResolvedValue({ data: makeAutomatedOutlineRun() });
    render(<TestRunDetail run={makeAutomatedOutlineRun()} />);

    fireEvent.click(await screen.findByTestId('remove-row-0'));
    await waitFor(() => expect(mockRemoveOutlineExecutionItem).toHaveBeenCalledWith(1, 100, 21));
  });

  it('disables membership controls after dispatch', async () => {
    const dispatched = {
      ...makeAutomatedOutlineRun(),
      currentExecution: makeExecution({ githubRunId: '999', startedAt: '2026-01-02T00:00:00.000Z', status: 'running' }),
    };
    render(<TestRunDetail run={dispatched} />);

    expect(await screen.findByTestId('membership-frozen-banner')).toBeTruthy();
    expect(((await screen.findByTestId('remove-row-0')) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('add-row-1') as HTMLButtonElement).disabled).toBe(true);
  });

  it('uses checkboxes for included and available example rows', async () => {
    mockGet.mockResolvedValue({ data: makeAutomatedOutlineRun() });
    render(<TestRunDetail run={makeAutomatedOutlineRun()} />);

    expect(await screen.findByText('Example rows for Execution #1')).toBeTruthy();
    const included = screen.getByTestId('remove-row-0') as HTMLInputElement;
    const available = screen.getByTestId('add-row-1') as HTMLInputElement;
    expect(included.type).toBe('checkbox');
    expect(included.checked).toBe(true);
    expect(included.getAttribute('aria-label')).toMatch(/Remove FEED-1#0 in Execution #1/);
    expect(available.checked).toBe(false);
    expect(available.getAttribute('aria-label')).toMatch(/Include FEED-1#1 in Execution #1/);
  });

  it('hides and shows the membership panel card', async () => {
    mockGet.mockResolvedValue({ data: makeAutomatedOutlineRun() });
    render(<TestRunDetail run={makeAutomatedOutlineRun()} />);

    expect(await screen.findByTestId('membership-search')).toBeTruthy();
    fireEvent.click(screen.getByTestId('membership-toggle-panel'));
    expect(screen.queryByTestId('membership-search')).toBeNull();
    expect(screen.getByText('1 scenario outline')).toBeTruthy();
    expect(screen.getByTestId('membership-toggle-panel').textContent).toMatch(/Show/);

    fireEvent.click(screen.getByTestId('membership-toggle-panel'));
    expect(screen.getByTestId('membership-search')).toBeTruthy();
    expect(screen.getByTestId('membership-toggle-panel').textContent).toMatch(/Hide/);
  });

  it('collapses many outline parents until search matches', async () => {
    const items: any[] = [];
    for (let index = 0; index < 4; index += 1) {
      const parentId = 100 + index * 10;
      const content = outlineContent.replace('feed pets', `feed pets ${index}`);
      const childBase = {
        artifacts: [],
        stepStatuses: null,
        notes: null,
        assignedTo: null,
        testCase: { folder: { name: 'Core' }, folderId: 1, title: `feed pets ${index}`, refId: `FEED-${index}`, content },
      };
      items.push({
        id: parentId,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        executionStatus: 'not_executed',
        snapshotTitle: `feed pets ${index}`,
        snapshotSteps: { rawContent: content },
        ...childBase,
      });
      items.push({
        id: parentId + 1,
        parentOutlineId: parentId,
        outlineIdx: 0,
        tcRefId: `FEED-${index}#0`,
        executionStatus: 'not_executed',
        snapshotTitle: 'feed apple',
        snapshotSteps: { rawContent: 'Scenario: feed apple\nGiven I feed apple' },
        ...childBase,
      });
    }
    const run = { ...makeAutomatedOutlineRun(), items };
    mockGet.mockResolvedValue({ data: run });
    render(<TestRunDetail run={run} />);

    const parent120 = await screen.findByTestId('outline-parent-120');
    expect(within(parent120).queryByTestId('outline-row-0')).toBeNull();

    fireEvent.change(screen.getByTestId('membership-search'), { target: { value: 'FEED-2' } });
    await waitFor(() => expect(within(screen.getByTestId('outline-parent-120')).getByTestId('outline-row-0')).toBeTruthy());
  });

  it('keeps expanded outlines open after a membership change refreshes the run', async () => {
    const items: any[] = [];
    for (let index = 0; index < 4; index += 1) {
      const parentId = 100 + index * 10;
      const content = outlineContent.replace('feed pets', `feed pets ${index}`);
      const childBase = {
        artifacts: [],
        stepStatuses: null,
        notes: null,
        assignedTo: null,
        testCase: { folder: { name: 'Core' }, folderId: 1, title: `feed pets ${index}`, refId: `FEED-${index}`, content },
      };
      items.push({
        id: parentId,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        executionStatus: 'not_executed',
        snapshotTitle: `feed pets ${index}`,
        snapshotSteps: { rawContent: content },
        ...childBase,
      });
      items.push({
        id: parentId + 1,
        parentOutlineId: parentId,
        outlineIdx: 0,
        tcRefId: `FEED-${index}#0`,
        executionStatus: 'not_executed',
        snapshotTitle: 'feed apple',
        snapshotSteps: { rawContent: 'Scenario: feed apple\nGiven I feed apple' },
        ...childBase,
      });
    }
    const run = { ...makeAutomatedOutlineRun(), items };
    mockGet.mockResolvedValue({ data: run });
    render(<TestRunDetail run={run} />);

    const parent = await screen.findByTestId('outline-parent-100');
    fireEvent.click(within(parent).getByTestId('toggle-outline-parent-100'));
    expect(within(parent).getByTestId('outline-row-0')).toBeTruthy();

    mockGet.mockResolvedValue({
      data: { ...run, items: run.items.map((item: { id: number }) => ({ ...item })) },
    });
    fireEvent.click(within(parent).getByTestId('add-row-1'));

    await waitFor(() => expect(mockAddOutlineExecutionItem).toHaveBeenCalled());
    expect(within(screen.getByTestId('outline-parent-100')).getByTestId('outline-row-0')).toBeTruthy();
    expect(within(screen.getByTestId('outline-parent-110')).queryByTestId('outline-row-0')).toBeNull();
  });
});

describe('TestRunDetail UX polish', () => {
  describe('deleted source test cases', () => {
    const deletedSourceRun = (overrides: Record<string, unknown>) => {
      const run = makeRun();
      run.items[0] = {
        ...run.items[0], testCaseId: 5, tcRefId: 'TC-1', snapshotTitle: 'Login at execution time', ...overrides,
      };
      return run;
    };

    it('shows the execution-time content with a Source deleted badge and no link to the trashed case', () => {
      render(<TestRunDetail run={deletedSourceRun({ sourceDeletedAt: '2026-11-09T00:00:00Z' })} />);

      expect(screen.getByTestId('source-deleted-10')).toBeTruthy();
      expect(screen.getByText('Login at execution time')).toBeTruthy();
      expect(screen.getByText('Login at execution time').closest('a')).toBeNull();
    });

    it('still renders a purged item whose source case link is gone', () => {
      render(<TestRunDetail run={deletedSourceRun({ testCaseId: null, testCase: null, sourceDeletedAt: '2026-11-09T00:00:00Z' })} />);

      expect(screen.getByTestId('source-deleted-10')).toBeTruthy();
      expect(screen.getByText('Login at execution time')).toBeTruthy();
    });

    it('does not badge or unlink an item whose source is intact', () => {
      render(<TestRunDetail run={deletedSourceRun({ sourceDeletedAt: null })} />);

      expect(screen.queryByTestId('source-deleted-10')).toBeNull();
      expect(screen.getByText('Login at execution time').closest('a')).not.toBeNull();
    });
  });

  it('renders In Progress for locked automated rows with in_progress status', () => {
    const run = {
      ...makeRun(),
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'github' },
      items: [{
        id: 10,
        executionStatus: 'in_progress',
        artifacts: [],
        stepStatuses: null,
        notes: null,
        assignedTo: null,
        testCase: {
          folder: { name: 'Core' },
          folderId: 1,
          title: 'Login',
          refId: 'TC-1',
          content: 'Given user logs in\nWhen user waits\nThen user sees home',
          projectId: 7,
          id: 1,
        },
      }],
    } as any;
    render(<TestRunDetail run={run} />);
    expect(screen.getByTestId('item-status-10').textContent).toMatch(/In Progress/);
  });

  it('shows step count without a zero numerator when no steps are marked', () => {
    render(<TestRunDetail run={makeRun()} />);
    expect(screen.getByTestId('step-progress-10').textContent).toMatch(/^\d+ steps$/);
    expect(screen.getByTestId('step-progress-10').textContent).not.toMatch(/^0\//);
  });

  it('shows aggregated caption on outline parent headers', () => {
    render(<TestRunDetail run={makeManualOutlineRun()} />);
    expect(screen.getByText('Aggregated')).toBeTruthy();
    expect(screen.getByTestId('outline-status-20').getAttribute('title')).toBe('Derived from example rows');
  });

  it('lists outline child refs before compiled titles', () => {
    render(<TestRunDetail run={makeAutomatedOutlineRun()} />);
    const link = screen.getByText('feed apple').closest('a');
    expect(link?.textContent?.indexOf('FEED-1#0')).toBeLessThan(link?.textContent?.indexOf('feed apple') ?? -1);
  });

  it('filters results to outline groups only', () => {
    const run = {
      ...makeManualOutlineRun(),
      items: [
        {
          id: 5,
          executionStatus: 'passed',
          artifacts: [],
          stepStatuses: null,
          notes: null,
          assignedTo: null,
          testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Plain case', refId: 'TC-PLAIN', content: 'Given plain' },
        },
        ...makeManualOutlineRun().items,
      ],
    } as any;
    render(<TestRunDetail run={run} />);

    expect(screen.getByText('Plain case')).toBeTruthy();
    fireEvent.change(screen.getByTestId('result-type-filter'), { target: { value: 'outlines' } });
    expect(screen.queryByText('Plain case')).toBeNull();
    expect(screen.getByTestId('outline-group-20')).toBeTruthy();
  });

});

describe('TestRunDetail measurement placement', () => {
  it('omits measurement for manual runs', () => {
    render(<TestRunDetail run={makeRun()} />);
    expect(screen.queryByRole('button', { name: 'Is measured' })).toBeNull();
  });

  it('keeps measurement available when viewing a historical automated build', async () => {
    navState.search = 'build=1';
    mockListExecutions.mockResolvedValue({ data: [makeExecution({ id: 99, executionIndex: 1 })], meta: { page: 1, limit: 5, total: 2, pages: 1 } });
    mockGetExecution.mockResolvedValue({ data: makeExecution({ id: 99, executionIndex: 1, status: 'completed' }) });
    render(<TestRunDetail run={{ ...makeRun(), executionMode: 'automated', currentExecutionId: 100, currentExecution: makeExecution({ executionIndex: 2 }) } as any} />);
    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('(history)'));
    const star = screen.getByRole('button', { name: 'Is measured' });
    expect(star).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Run A' }).parentElement?.contains(star)).toBe(true);
  });
});
