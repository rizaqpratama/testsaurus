import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import BuildExclusionsPanel from './BuildExclusionsPanel';
import { projectsApi } from '@/lib/api/projects';

const role = vi.hoisted(() => ({ admin: false }));
vi.mock('@/store', () => ({ useAppStore: (selector: any) => selector({ currentUser: { isSuperAdmin: role.admin } }) }));
vi.mock('@/lib/api/projects', () => ({ projectsApi: { getErrorRateExclusions: vi.fn(), updateErrorRateExclusion: vi.fn() } }));
const event = { id: 1, testRunName: 'Regression', executionId: 10, executionIndex: 2, excluded: true, reason: 'Environment outage', actorName: 'Alice', changedAt: '2026-11-03T00:00:00Z' };
const builds = [{ executionId: 10, executionIndex: 2 }] as any;
beforeEach(() => {
  vi.resetAllMocks(); role.admin = false;
  vi.mocked(projectsApi.getErrorRateExclusions).mockResolvedValue({ data: [] } as any);
  vi.mocked(projectsApi.updateErrorRateExclusion).mockResolvedValue({ data: event } as any);
});
afterEach(cleanup);

it('shows exclusion reasons and actors to readers without mutation controls', async () => {
  vi.mocked(projectsApi.getErrorRateExclusions).mockResolvedValue({ data: [event] } as any);
  render(<BuildExclusionsPanel projectId={1} testRunId={4} builds={builds} />);
  await screen.findByText('Environment outage');
  expect(screen.getByText('Alice')).toBeTruthy();
  expect(screen.queryByLabelText('Reason')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Exclude build' })).toBeNull();
});

it('requires a reason and submits an exclusion only for a Super Admin', async () => {
  role.admin = true;
  render(<BuildExclusionsPanel projectId={1} testRunId={4} builds={builds} />);
  fireEvent.change(await screen.findByLabelText('Build to exclude or restore'), { target: { value: '10' } });
  expect((screen.getByRole('button', { name: 'Exclude build' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Environment outage ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Exclude build' }));
  await waitFor(() => expect(projectsApi.updateErrorRateExclusion).toHaveBeenCalledWith(1, 10, true, 'Environment outage'));
  await screen.findByText(/This saved calculation is unchanged/);
});

it('can restore excluded builds even when they are absent from the current snapshot', async () => {
  role.admin = true;
  vi.mocked(projectsApi.getErrorRateExclusions).mockResolvedValue({ data: [event] } as any);
  vi.mocked(projectsApi.updateErrorRateExclusion).mockResolvedValue({ data: { ...event, excluded: false } } as any);
  render(<BuildExclusionsPanel projectId={1} builds={[]} />);
  fireEvent.change(await screen.findByLabelText('Build to exclude or restore'), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Environment verified' } });
  fireEvent.click(screen.getByRole('button', { name: 'Restore build' }));
  await waitFor(() => expect(projectsApi.updateErrorRateExclusion).toHaveBeenCalledWith(1, 10, false, 'Environment verified'));
});
