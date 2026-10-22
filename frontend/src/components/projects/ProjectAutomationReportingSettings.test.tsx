import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectAutomationReportingSettings from './ProjectAutomationReportingSettings';

const { get, update, list, access } = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), list: vi.fn(), access: { write: true } }));
vi.mock('@/lib/api/projects', () => ({ projectsApi: { getAutomationReportingRuns: get, updateAutomationReportingRuns: update } }));
vi.mock('@/lib/api/test-runs', () => ({ testRunsApi: { list } }));
vi.mock('@/lib/useProjectScope', () => ({ useHasScope: () => access.write }));
const run = (id: number) => ({ id, name: `Run ${id}`, branch: 'main', status: 'completed' });
afterEach(cleanup);
beforeEach(() => {
  vi.resetAllMocks(); access.write = true;
  get.mockResolvedValue({ data: [run(1), run(2)] });
  list.mockResolvedValue({ data: [run(4)] });
  update.mockResolvedValue({ data: [run(2), run(3), run(4)] });
});

describe('Test Runs Measurement overview', () => {
  it('saves only explicit edits and displays concurrent changes returned by the server', async () => {
    const view = render(<ProjectAutomationReportingSettings projectId={7} />);
    await screen.findByText('Selected runs (2/50)');
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
    await screen.findByText('Selected runs (3/50)');
    expect(update).toHaveBeenCalledWith(7, [4], [1]);
    expect(screen.getByText('Run 3')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('00:10 UTC');
    view.unmount();
    get.mockResolvedValue({ data: [run(2), run(3), run(4)] });
    render(<ProjectAutomationReportingSettings projectId={7} />);
    await screen.findByText('Selected runs (3/50)');
  });

  it('retains selection edits when searching', async () => {
    render(<ProjectAutomationReportingSettings projectId={7} />);
    await screen.findByText('Selected runs (2/50)');
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search automated test runs' }), { target: { value: 'other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(7, [4], []));
  });

  it('retains edits after a failed save and allows retry', async () => {
    update.mockRejectedValueOnce(new Error('At most 50 test runs can be measured'));
    render(<ProjectAutomationReportingSettings projectId={7} />);
    await screen.findByText('Selected runs (2/50)');
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
    await screen.findByRole('alert');
    expect(screen.getByText('Selected runs (3/50)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
    await screen.findByRole('status');
    expect(update).toHaveBeenLastCalledWith(7, [4], []);
  });

  it('does not offer selection changes to readers', async () => {
    access.write = false;
    render(<ProjectAutomationReportingSettings projectId={7} />);
    await screen.findByText('Selected runs (2/50)');
    expect(screen.queryByRole('button', { name: 'Save selection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  });

  it('does not allow saving an empty selection after loading fails', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    render(<ProjectAutomationReportingSettings projectId={7} />);
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Save selection' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Selected runs (2/50)');
  });
});
