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
    expect(screen.getByText('Continue investigation locally').closest('details')?.open).toBe(false);
    expect(screen.getByRole('button', { name: 'Copy updated prompt' }).closest('details')?.open).toBe(false);
    fireEvent.click(screen.getByText('Continue investigation locally'));
    expect(screen.getByText('Preview updated prompt').closest('details')?.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Copy updated prompt' }));
    await screen.findByText('Copied');
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('repairJob=10'));
    expect(writeText.mock.calls[0][0]).toContain('No PR is available');
  });
  it('provides selectable preview text if clipboard access fails', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } });
    render(<RepairAgentPrompt job={job} />);
    fireEvent.click(screen.getByText('Continue investigation locally'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy updated prompt' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Open Preview updated prompt'));
    fireEvent.click(screen.getByText('Preview updated prompt'));
    expect(screen.getByLabelText('Local agent prompt').textContent).toContain('repairJob=10');
  });
  it.each(['queued', 'running'] as const)('hides all local prompt controls while %s', (status) => {
    const { container } = render(<RepairAgentPrompt job={{ ...job, status }} />);
    expect(container.textContent).toBe('');
  });
  it('uses Validate locally for a published PR, and hides the handoff for fully prepared unpublished fixes', () => {
    const { rerender, container } = render(<RepairAgentPrompt job={{ ...job, status: 'patch_ready', cases: [], publicationStatus: 'off' }} />);
    expect(container.textContent).toBe('');
    rerender(<RepairAgentPrompt job={{ ...job, status: 'patch_ready', pullRequestUrl: 'https://github.com/team/qa/pull/12' }} />);
    expect(screen.getByText('Validate locally').closest('details')?.open).toBe(false);
  });
  it('refreshes preview and copied text when the displayed worker findings change', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const finding = { cause: 'unknown', action: 'investigate', confidence: 'low', reasoning: 'Initial diagnosis', limitations: ['Initial blocker'], evidence: [] };
    const saved = { ...job, cases: [{ itemId: 1, refId: 'TC-1', title: 'Login', artifacts: [], finding }] } as unknown as AutomationRepairJob;
    const { rerender } = render(<RepairAgentPrompt job={saved} />);
    fireEvent.click(screen.getByText('Continue investigation locally'));
    fireEvent.click(screen.getByText('Preview updated prompt'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy updated prompt' }));
    await screen.findByText('Copied');
    rerender(<RepairAgentPrompt job={{ ...saved, cases: [{ ...saved.cases![0], finding: { ...saved.cases![0].finding!, summary: 'Latest diagnosis', limitations: ['Missing final screenshot'] } }] }} />);
    expect(screen.getByLabelText('Local agent prompt').textContent).toContain('Latest diagnosis');
    expect(screen.getByLabelText('Local agent prompt').textContent).toContain('Missing final screenshot');
    expect(screen.getByLabelText('Local agent prompt').textContent).not.toContain('Initial diagnosis');
    await waitFor(() => expect(screen.queryByText('Copied')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Copy updated prompt' }));
    await screen.findByText('Copied');
    expect(writeText.mock.lastCall?.[0]).toContain('Latest diagnosis');
    expect(writeText.mock.lastCall?.[0]).toContain('Missing final screenshot');
    expect(writeText.mock.lastCall?.[0]).not.toContain('Initial blocker');
  });
});
