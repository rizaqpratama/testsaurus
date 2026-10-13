import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TestRun } from '@/types';
import AutomatedRepairLab from './AutomatedRepairLab';

const { mockList, mockGet, mockCreate, mockSettings, mockPublish } = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockGet: vi.fn(),
  mockCreate: vi.fn(),
  mockSettings: vi.fn(),
  mockPublish: vi.fn(),
}));

vi.mock('@/lib/api/automation-repairs', () => ({
  automationRepairsApi: { list: mockList, get: mockGet, create: mockCreate, settings: mockSettings, publish: mockPublish },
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
    const job = { id: 91, status: 'patch_ready', sourceCommit: 'a'.repeat(40), createdAt: '2026-10-13T00:00:00Z', publicationStatus: 'failed', publicationError: 'Permission missing' };
    mockList.mockResolvedValue({ data: [job] });
    mockGet.mockResolvedValue({ data: job });
    mockPublish.mockResolvedValue({ data: job });
    render(<AutomatedRepairLab run={run} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry draft PR' }));
    await waitFor(() => expect(mockPublish).toHaveBeenCalledWith(116, 91));
  });

  it('runs the local demo without creating a backend repair job', async () => {
    render(<AutomatedRepairLab run={run} />);

    fireEvent.click(await screen.findByTestId('simulate-repair-button'));
    expect(await screen.findByTestId('local-repair-simulation')).toBeTruthy();
    expect(await screen.findByText(/This previews the job stages in your browser/i)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('local-simulation-status').textContent).toMatch(/Local simulation complete/i), { timeout: 5000 });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
