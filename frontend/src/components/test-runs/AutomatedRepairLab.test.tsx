import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TestRun } from '@/types';
import AutomatedRepairLab from './AutomatedRepairLab';

const { mockList, mockGet, mockCreate } = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockGet: vi.fn(),
  mockCreate: vi.fn(),
}));

vi.mock('@/lib/api/automation-repairs', () => ({
  automationRepairsApi: { list: mockList, get: mockGet, create: mockCreate },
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
    mockList.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  it('explains that a full source commit is required and prevents an unusable repair request', async () => {
    render(<AutomatedRepairLab run={run} />);

    const queueButton = await screen.findByTestId('queue-repair-button');
    expect((await screen.findByRole('status')).textContent).toMatch(/no exact Git commit SHA recorded/i);
    await waitFor(() => expect(queueButton.hasAttribute('disabled')).toBe(true));

    fireEvent.click(queueButton);
    expect(mockCreate).not.toHaveBeenCalled();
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
