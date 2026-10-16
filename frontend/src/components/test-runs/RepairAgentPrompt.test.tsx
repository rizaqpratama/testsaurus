import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AutomationRepairJob } from '@/lib/api/automation-repairs';
import { RepairAgentPrompt } from './RepairAgentPrompt';

const job = { id: 10, projectId: 1, testRunId: 116, executionId: 165, repositoryOwner: 'team', repositoryName: 'qa', status: 'triaged', cases: [] } as unknown as AutomationRepairJob;

describe('copy local-agent prompt', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  it('keeps the preview collapsed, copies the selected repair, and announces success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<RepairAgentPrompt job={job} />);
    expect(screen.getByText('Preview prompt').closest('details')?.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Copy agent prompt' }));
    await screen.findByText('Copied');
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('repairJob=10'));
    expect(writeText.mock.calls[0][0]).toContain('No PR is available');
  });
  it('provides selectable preview text if clipboard access fails', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } });
    render(<RepairAgentPrompt job={job} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy agent prompt' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Open Preview prompt'));
    fireEvent.click(screen.getByText('Preview prompt'));
    expect(screen.getByLabelText('Local agent prompt').textContent).toContain('repairJob=10');
  });
});
