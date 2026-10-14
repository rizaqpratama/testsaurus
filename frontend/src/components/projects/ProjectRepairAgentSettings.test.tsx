import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProjectRepairAgentSettings from './ProjectRepairAgentSettings';
const { getSettings, updateSettings } = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn() }));
vi.mock('@/lib/api/automation-repairs', () => ({ automationRepairsApi: { settings: getSettings, updateSettings } }));
const config = { projectId: 1, repositories: ['ninja-van/qa-cs---py', 'other-team/qa-orders'], baseBranch: 'master', sourceMode: 'latest_branch', autoPublishDraft: false,
  publisherTokenConfigured: true, encryptionReady: true, workerOnline: true, workerLastSeenAt: null };
describe('ProjectRepairAgentSettings', () => {
  beforeEach(() => { vi.clearAllMocks(); getSettings.mockResolvedValue({ data: config }); updateSettings.mockResolvedValue({ data: config }); });
  afterEach(cleanup);
  it('shows worker status and preserves a credential when the password is blank', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    expect(await screen.findByText('Online')).toBeTruthy();
    expect(screen.queryByLabelText('Pause repairs for this project')).toBeNull();
    expect(screen.queryByLabelText('Allow repair jobs')).toBeNull();
    expect(screen.getByText(/these shared settings do not activate any run/)).toBeTruthy();
    expect((screen.getByLabelText('GitHub publishing token') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Base branch'), { target: { value: 'develop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, { baseBranch: 'develop', sourceMode: 'latest_branch', autoPublishDraft: false, queueMode: 'manual', dailyTime: '02:00', timeZone: 'UTC' }));
  });
  it('leaves daily queue disabled by default and saves an explicit time and timezone when enabled', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    const toggle = await screen.findByLabelText('Automatically queue repairs daily');
    expect((toggle as HTMLInputElement).checked).toBe(false);
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Daily time'), { target: { value: '04:00' } });
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Asia/Jakarta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, expect.objectContaining({ queueMode: 'daily', dailyTime: '04:00', timeZone: 'Asia/Jakarta' })));
  });
  it('lists workflow repositories and saves a blank branch override', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    expect(await screen.findByText('other-team/qa-orders')).toBeTruthy();
    expect(screen.queryByLabelText('Repository')).toBeNull();
    fireEvent.change(screen.getByLabelText('Base branch'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, expect.objectContaining({ baseBranch: '' })));
  });

  it('sends a new publishing token on save and clears the input afterwards', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    const token = await screen.findByLabelText('GitHub publishing token');
    fireEvent.change(token, { target: { value: 'new-test-token' } });
    fireEvent.click(screen.getByLabelText('Automatically create draft PRs'));
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, expect.objectContaining({ autoPublishDraft: true, publisherToken: 'new-test-token' })));
    await waitFor(() => expect((token as HTMLInputElement).value).toBe(''));
  });
  it('explicitly removes the credential without enabling automatic publishing', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    fireEvent.click(await screen.findByLabelText('Remove the saved publishing credential when saving'));
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, expect.objectContaining({ clearPublisherToken: true, autoPublishDraft: false })));
  });
});
