import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TestRun } from '@/types';
import AutomatedRepairLab from './AutomatedRepairLab';

const { mockList, mockGet, mockCreate, mockSettings, mockPublish, mockRetry } = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockGet: vi.fn(),
  mockCreate: vi.fn(),
  mockSettings: vi.fn(),
  mockPublish: vi.fn(),
  mockRetry: vi.fn(),
}));

vi.mock('@/lib/api/automation-repairs', () => ({
  automationRepairsApi: { list: mockList, get: mockGet, create: mockCreate, settings: mockSettings, publish: mockPublish, retry: mockRetry },
}));
vi.mock('@/lib/api/test-runs', () => ({ testRunsApi: {} }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('view=repair-lab'),
  usePathname: () => '/projects/1/test-runs/116',
}));

const run = {
  id: 116,
  projectId: 1,
  name: 'Regression',
  executionMode: 'automated',
  repairAgentEnabled: true,
  commit: null,
  currentExecution: {
    id: 601,
    executionIndex: 6,
    branch: 'master',
    commit: null,
    items: [{
      id: 1,
      executionStatus: 'failed',
      tcRefId: 'TC-1',
      snapshotTitle: 'A failed scenario',
      errorLog: 'AssertionError',
    }],
  },
} as unknown as TestRun;

describe('AutomatedRepairLab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettings.mockResolvedValue({ data: { enabled: true, sourceMode: 'execution_commit', baseBranch: 'master' } });
    mockList.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  it('shows retry reasoning without a scenario retry or publishing action', async () => {
    const classified = { id: 93, status: 'triaged', phase: 'finished', attemptCount: 1, createdAt: '2026-10-13', events: [],
      triage: { cause: 'environment', repeatability: 'suspected_intermittent', action: 'retry', confidence: 'medium',
        reasoning: 'The failure log shows a transient connection reset before the first assertion.', evidence: ['TC-1, failed step 1'], limitations: ['No scenario rerun was performed.'] } };
    mockList.mockResolvedValue({ data: [classified] });
    mockGet.mockResolvedValue({ data: classified });
    render(<AutomatedRepairLab run={run} />);
    expect(await screen.findByRole('region', { name: 'Failure classification' })).toBeTruthy();
    expect(screen.getAllByText(/transient connection reset/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Recommendation only/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry investigation' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create draft PR' })).toBeNull();
    expect(mockPublish).not.toHaveBeenCalled();
    expect(mockRetry).not.toHaveBeenCalled();
  });

  it('prevents repair requests until this run opts in and links to its settings', async () => {
    render(<AutomatedRepairLab run={{ ...run, repairAgentEnabled: false }} />);
    expect(await screen.findByText(/Repair agent is off for this run/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit test run' }).getAttribute('href')).toBe('/projects/1/test-runs/116/settings');
    fireEvent.click(screen.getByTestId('queue-repair-button'));
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('explains that a full source commit is required and prevents an unusable repair request', async () => {
    render(<AutomatedRepairLab run={run} />);

    const queueButton = await screen.findByTestId('queue-repair-button');
    expect((await screen.findByRole('status')).textContent).toMatch(/no exact Git commit SHA or linked GitHub Actions run/i);
    await waitFor(() => expect(queueButton.hasAttribute('disabled')).toBe(true));

    fireEvent.click(queueButton);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('allows a real queue request when the linked Actions run can supply the exact source SHA', async () => {
    const runWithActionsRun = {
      ...run,
      currentExecution: { ...run.currentExecution, githubRunId: '12345' },
    } as TestRun;
    mockCreate.mockResolvedValue({ data: { id: 91, status: 'queued' } });

    render(<AutomatedRepairLab run={runWithActionsRun} />);

    const queueButton = await screen.findByTestId('queue-repair-button');
    await waitFor(() => expect(queueButton.hasAttribute('disabled')).toBe(false));
    expect(screen.getByText(/resolve the exact commit from this execution’s GitHub Actions run/i)).toBeTruthy();

    fireEvent.click(queueButton);
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(116, { executionId: 601, itemIds: [1] }));
  });

  it('queues the latest branch without a historical execution SHA', async () => {
    mockSettings.mockResolvedValue({ data: { enabled: true, sourceMode: 'latest_branch', baseBranch: 'master' } });
    mockCreate.mockResolvedValue({ data: { id: 92, status: 'queued' } });
    render(<AutomatedRepairLab run={run} />);
    const button = screen.getByTestId('queue-repair-button');
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    expect(screen.getByText(/fetch master and record its SHA/)).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(116, { executionId: 601, itemIds: [1] }));
  });

  it('queues a publication retry for a retained patch', async () => {
    mockSettings.mockResolvedValue({ data: { enabled: true, sourceMode: 'latest_branch', publisherTokenConfigured: true } });
    const job = { id: 91, triage: { protocolVersion: 2, evidenceValidated: true, cases: [{ itemId: 1, repeatability: 'unknown', baselineState: 'defect_present', confidence: 'high', action: 'repair', cause: 'automation_defect', expectedBehavior: 'Loads', observedBehavior: 'Missing anchor', whyAutomationIsWrong: 'Anchor mismatch', intentImpact: 'preserves', expectationCitations: [], evidence: [], limitations: [] }], baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high', reasoning: 'Selector mismatch', evidence: ['TC-1'], limitations: [] }, status: 'patch_ready', sourceCommit: 'a'.repeat(40), createdAt: '2026-10-13T00:00:00Z', publicationStatus: 'failed', publicationError: 'Permission missing' };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    mockPublish.mockResolvedValue({ data: job });
    render(<AutomatedRepairLab run={run} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry draft PR' }));
    await waitFor(() => expect(mockPublish).toHaveBeenCalledWith(116, 91));
  });

  it('retries a failed investigation and keeps the retry on the same job', async () => {
    const job = {
      id: 91,
      decisionContext: { protocolVersion: 2, sources: [], comparisons: [] },
      status: 'failed',
      phase: 'finished',
      repositoryOwner: 'ninja-van',
      repositoryName: 'qa-cs---py',
      sourceCommit: 'a'.repeat(40),
      createdAt: '2026-10-13T00:00:00Z',
      diagnosis: 'Codex session expired',
      attempts: [],
    };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    mockRetry.mockResolvedValue({ data: { ...job, status: 'queued', diagnosis: null } });
    render(<AutomatedRepairLab run={run} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry investigation' }));
    await waitFor(() => expect(mockRetry).toHaveBeenCalledWith(116, 91));
  });

  it('shows persisted attempt history, runtime metadata, and classification', async () => {
    const job = {
      id: 91,
      decisionContext: { protocolVersion: 2, sources: [], comparisons: [] },
      status: 'failed',
      phase: 'finished',
      repositoryOwner: 'ninja-van',
      repositoryName: 'qa-cs---py',
      sourceCommit: 'a'.repeat(40),
      createdAt: '2026-10-13T00:00:00Z',
      diagnosis: 'Failure could not be reproduced',
      result: { report: 'report', validation: 'not_run', changedPaths: [], proposedClassification: 'not_reproduced' },
      attempts: [{
        id: 1,
        jobId: 91,
        attemptNumber: 1,
        workerId: 'repair-worker-1',
        startedAt: '2026-10-13T00:00:00Z',
        finishedAt: '2026-10-13T00:01:00Z',
        status: 'failed',
        phase: 'finished',
        sourceCommit: 'a'.repeat(40),
        runtimeMetadata: { codexVersion: '1.2.3', nodeVersion: '24.0.0' },
        sessionId: 'session-1',
        diagnosis: 'Failure could not be reproduced',
        patchDiff: null,
        result: { report: 'report', validation: 'not_run', changedPaths: [], proposedClassification: 'not_reproduced' },
      }],
    };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    render(<AutomatedRepairLab run={run} />);
    const history = (await screen.findByText('Investigation attempts')).closest('details');
    expect(history?.hasAttribute('open')).toBe(false);
    fireEvent.click(screen.getByText('Investigation attempts'));
    fireEvent.click(screen.getByText('Worker details'));
    expect(screen.getByText('repair-worker-1')).toBeTruthy();
    expect(screen.getByText('Codex Version:')).toBeTruthy();
    expect(screen.getAllByText('not reproduced').length).toBeGreaterThan(0);
  });

  it('keeps an unpublished revision separate from its existing PR', async () => {
    const job = { id: 95, status: 'patch_ready', phase: 'finished', attemptCount: 2, createdAt: '2026-10-14', publicationStatus: 'off', pullRequestUrl: 'https://github.com/example/qa/pull/16', patchDiff: 'new cumulative proposal', triage: { protocolVersion: 2, evidenceValidated: true, cases: [{ itemId: 1, repeatability: 'unknown', baselineState: 'defect_present', confidence: 'high', action: 'repair', cause: 'automation_defect', expectedBehavior: 'Loads', observedBehavior: 'Missing anchor', whyAutomationIsWrong: 'Anchor mismatch', intentImpact: 'preserves', expectationCitations: [], evidence: [], limitations: [] }], baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high', reasoning: 'Selector mismatch', evidence: [], limitations: [] } };
    mockList.mockResolvedValue({ data: [job] }); mockGet.mockResolvedValue({ data: job });
    mockSettings.mockResolvedValue({ data: { publisherTokenConfigured: true, evidenceProtocolReady: true } });
    render(<AutomatedRepairLab run={run} />);
    expect(await screen.findByRole('heading', { name: 'Proposed fix ready' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Existing PR.*previous proposal/ }).getAttribute('href')).toBe(job.pullRequestUrl);
    expect(screen.queryByRole('link', { name: 'Open draft PR' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Update existing draft PR' })).toBeTruthy();
  });

  it('puts the published draft and QA next step ahead of old failed worker attempts', async () => {
    const job = { id: 94, status: 'patch_ready', phase: 'finished', attemptCount: 2, createdAt: '2026-10-13',
      sourceBranch: 'repair-baseline', sourceCommit: 'a'.repeat(40), executionCommit: 'b'.repeat(40),
      pullRequestUrl: 'https://github.com/example/qa/pull/16', publicationStatus: 'published',
      attempts: [{ id: 1, jobId: 94, attemptNumber: 1, status: 'failed', phase: 'finished', diagnosis: 'Lease expired' }],
    };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    render(<AutomatedRepairLab run={run} />);
    expect(await screen.findByRole('heading', { name: 'Draft PR ready for QA' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open draft PR' }).getAttribute('href')).toBe(job.pullRequestUrl);
    expect(screen.getByText(/Check out the PR branch, run the failed scenarios/)).toBeTruthy();
    expect(screen.getByText('Lease expired').closest('details')?.hasAttribute('open')).toBe(false);
    expect(screen.getByText(/repair-baseline/).textContent).toContain('aaaaaaaaaaaa');
    expect(screen.getByText('bbbbbbbbbbbb')).toBeTruthy();
    expect(mockPublish).not.toHaveBeenCalled();
  });

  it('explains an already fixed baseline without offering a new patch or publication', async () => {
    const job = { id: 95, status: 'triaged', phase: 'finished', createdAt: '2026-10-13',
      triage: { protocolVersion: 2, evidenceValidated: true, cases: [{ itemId: 1, repeatability: 'unknown', baselineState: 'defect_present', confidence: 'high', action: 'repair', cause: 'automation_defect', expectedBehavior: 'Loads', observedBehavior: 'Missing anchor', whyAutomationIsWrong: 'Anchor mismatch', intentImpact: 'preserves', expectationCitations: [], evidence: [], limitations: [] }], baselineState: 'already_fixed', cause: 'automation_defect', repeatability: 'unknown',
        action: 'already_fixed', confidence: 'high', reasoning: 'The country selector guard is present.', evidence: [], limitations: [] },
    };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    render(<AutomatedRepairLab run={run} />);
    expect(await screen.findByRole('heading', { name: 'No new fix needed' })).toBeTruthy();
    expect(screen.getByText(/original failed execution is preserved/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open draft PR' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create draft PR' })).toBeNull();
  });

  it('keeps full failure logs collapsed and uses a labelled case checkbox', async () => {
    const failingRun = { ...run, currentExecution: { ...run.currentExecution, items: [{ id: 1, executionStatus: 'failed', tcRefId: 'TC-1', snapshotTitle: 'A failed scenario', errorLog: 'TimeoutError: selector missing&#10;Long stack trace' }] } } as TestRun;
    render(<AutomatedRepairLab run={failingRun} />);
    await screen.findByText(/no exact Git commit SHA/);
    const details = screen.getByText('Failure details · TC-1').closest('details');
    expect(details?.hasAttribute('open')).toBe(false);
    expect(details?.querySelector('pre')?.textContent).toBe('TimeoutError: selector missing\nLong stack trace');
    const checkbox = screen.getByRole('checkbox', { name: /TC-1 A failed scenario/ }) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);
  });

  it('shows estimated cost and token usage rather than a billing-unavailable message', async () => {
    const job = { id: 96, status: 'triaged', phase: 'finished', createdAt: '2026-10-13', result: { usage: { triage: { inputTokens: 1_000_000, cachedInputTokens: 800_000, outputTokens: 100_000, model: 'gpt-5.5', maxContextTokens: 50_000 } } } };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    render(<AutomatedRepairLab run={run} />);
    expect(await screen.findByRole('region', { name: 'Usage and estimated cost' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Usage and estimated cost' }).querySelector('dd')?.textContent).toBe('$4.40');
    expect(screen.getByText('Input tokens')).toBeTruthy();
    expect(screen.getByText('GPT-5.5')).toBeTruthy();
    expect(screen.queryByText(/gpt-5.5 standard API pricing/)).toBeNull();
    expect(screen.getByText(/Estimated from recorded token usage and published model rates/)).toBeTruthy();
    expect(screen.queryByText(/not reported/i)).toBeNull();
  });

});
