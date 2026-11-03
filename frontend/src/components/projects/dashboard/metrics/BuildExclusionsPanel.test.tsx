import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import BuildExclusionsPanel from './BuildExclusionsPanel';
import { projectsApi } from '@/lib/api/projects';

const role = vi.hoisted(() => ({ admin: false }));
vi.mock('@/store', () => ({ useAppStore: (selector: any) => selector({ currentUser: { isSuperAdmin: role.admin } }) }));
vi.mock('@/lib/api/projects', () => ({ projectsApi: { getErrorRateExclusions: vi.fn(), updateErrorRateExclusion: vi.fn() } }));
const event = { id: 1, testRunName: 'Regression', executionId: 10, executionIndex: 2, excluded: true, reason: 'Environment outage', actorName: 'Alice', changedAt: '2026-11-03T00:00:00Z' };
const build = { executionId: 10, executionIndex: 2, testRunName: 'Regression' } as any;
const panel = () => <BuildExclusionsPanel projectId={1}>{({ renderBuildAction }) => renderBuildAction(build)}</BuildExclusionsPanel>;
async function openExclusion() {
  const button = await screen.findByRole('button', { name: 'Exclude Regression build #2' });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
}
beforeEach(() => {
  vi.resetAllMocks(); role.admin = false;
  vi.mocked(projectsApi.getErrorRateExclusions).mockResolvedValue({ data: [] } as any);
  vi.mocked(projectsApi.updateErrorRateExclusion).mockResolvedValue({ data: event } as any);
});
afterEach(cleanup);

it('shows exclusion reasons and actors to readers without mutation controls', async () => {
  vi.mocked(projectsApi.getErrorRateExclusions).mockResolvedValue({ data: [event] } as any);
  render(panel());
  await screen.findByText('Environment outage');
  expect(screen.getByText('Alice')).toBeTruthy();
  expect(screen.queryByLabelText('Reason')).toBeNull();
  expect(screen.queryByRole('button', { name: /Exclude|Restore/ })).toBeNull();
});

it('requires a reason and submits an exclusion only for a Super Admin', async () => {
  role.admin = true;
  render(panel());
  await openExclusion();
  expect((screen.getByRole('button', { name: 'Exclude build' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Reason for exclusion'), { target: { value: ' Environment outage ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Exclude build' }));
  await waitFor(() => expect(projectsApi.updateErrorRateExclusion).toHaveBeenCalledWith(1, 10, true, 'Environment outage'));
  await screen.findByText(/This saved calculation is unchanged/);
});

it('can restore excluded builds even when they are absent from the current snapshot', async () => {
  role.admin = true;
  vi.mocked(projectsApi.getErrorRateExclusions).mockResolvedValue({ data: [event] } as any);
  vi.mocked(projectsApi.updateErrorRateExclusion).mockResolvedValue({ data: { ...event, excluded: false } } as any);
  render(<BuildExclusionsPanel projectId={1} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Restore Regression build #2' }));
  fireEvent.change(screen.getByLabelText('Reason for restoring'), { target: { value: 'Environment verified' } });
  fireEvent.click(screen.getByRole('button', { name: 'Restore build' }));
  await waitFor(() => expect(projectsApi.updateErrorRateExclusion).toHaveBeenCalledWith(1, 10, false, 'Environment verified'));
});

it('cancelling a confirmation makes no policy change', async () => {
  role.admin = true;
  render(panel());
  await openExclusion();
  fireEvent.change(screen.getByLabelText('Reason for exclusion'), { target: { value: 'Investigating' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(projectsApi.updateErrorRateExclusion).not.toHaveBeenCalled();
});

it('keeps the reason available when saving fails', async () => {
  role.admin = true;
  vi.mocked(projectsApi.updateErrorRateExclusion).mockRejectedValue(new Error('Save failed'));
  render(panel());
  await openExclusion();
  fireEvent.change(screen.getByLabelText('Reason for exclusion'), { target: { value: 'Environment outage' } });
  fireEvent.click(screen.getByRole('button', { name: 'Exclude build' }));
  await screen.findByText('Save failed');
  expect((screen.getByLabelText('Reason for exclusion') as HTMLTextAreaElement).value).toBe('Environment outage');
  expect(screen.getByRole('dialog')).toBeTruthy();
});
