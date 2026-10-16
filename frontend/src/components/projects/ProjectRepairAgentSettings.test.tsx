import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProjectRepairAgentSettings from './ProjectRepairAgentSettings';
const { getSettings, updateSettings } = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn() }));
vi.mock('@/lib/api/automation-repairs', () => ({ automationRepairsApi: { settings: getSettings, updateSettings } }));
const config = { projectId: 1, repositories: ['ninja-van/qa-cs---py', 'other-team/qa-orders'], baseBranch: 'master', sourceMode: 'latest_branch',
  publishingConfigured: true, workerOnline: true, workerLastSeenAt: null };
describe('ProjectRepairAgentSettings', () => {
  beforeEach(() => { vi.clearAllMocks(); getSettings.mockResolvedValue({ data: config }); updateSettings.mockResolvedValue({ data: config }); });
  afterEach(cleanup);
  it('shows platform publishing status without personal credential or opt-out controls', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    expect(await screen.findByText('Online')).toBeTruthy();
    expect(screen.queryByLabelText('Pause repairs for this project')).toBeNull();
    expect(screen.queryByLabelText('Allow repair jobs')).toBeNull();
    expect(screen.getByText(/these shared settings do not activate any run/)).toBeTruthy();
    expect(screen.queryByLabelText('GitHub publishing token')).toBeNull();
    expect(screen.queryByLabelText('Automatically create draft PRs')).toBeNull();
    expect(screen.getByText('Draft PR publishing configured')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Base branch'), { target: { value: 'develop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, { baseBranch: 'develop', sourceMode: 'latest_branch' }));
  });
  it('shows automatic triggering off locally without a daily schedule form', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    expect(await screen.findByText('Automatic build investigation off')).toBeTruthy();
    expect(screen.queryByLabelText('Automatically queue repairs daily')).toBeNull();
    expect(screen.getByText(/Use Investigate this build/)).toBeTruthy();
  });
  it('lists workflow repositories and saves a blank branch override', async () => {
    render(<ProjectRepairAgentSettings projectId={1} />);
    expect(await screen.findByText('other-team/qa-orders')).toBeTruthy();
    expect(screen.queryByLabelText('Repository')).toBeNull();
    fireEvent.change(screen.getByLabelText('Base branch'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save repair settings' }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith(1, expect.objectContaining({ baseBranch: '' })));
  });

  it('explains missing platform publishing setup without asking QA for a token', async () => {
    getSettings.mockResolvedValue({ data: { ...config, publishingConfigured: false } });
    render(<ProjectRepairAgentSettings projectId={1} />);
    expect(await screen.findByText('Draft PR publishing unavailable')).toBeTruthy();
    expect(screen.getByText(/Ask the platform administrator/)).toBeTruthy();
    expect(screen.queryByLabelText('GitHub publishing token')).toBeNull();
  });
});
