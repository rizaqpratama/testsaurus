import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDefaultExecutionLayout, finalizeExecutionLayoutForSave } from '@/types';
import { ApiError } from '@/lib/api/client';
import TestRunJobSettings from './TestRunJobSettings';

const { getRun, getConfiguration, saveConfiguration, getCase, push, access, explorer } = vi.hoisted(() => ({
  getRun: vi.fn(), getConfiguration: vi.fn(), saveConfiguration: vi.fn(), getCase: vi.fn(), push: vi.fn(),
  access: { read: true, write: true }, explorer: { props: null as any },
}));
vi.mock('@/lib/api/test-runs', () => ({ testRunsApi: { get: getRun, getAutomationConfiguration: getConfiguration, updateAutomationConfiguration: saveConfiguration } }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { get: getCase } }));
vi.mock('@/lib/api/folders', () => ({ foldersApi: { getTree: vi.fn().mockResolvedValue({ data: [{ id: 10, name: 'Auth', children: [] }] }), getTestCaseCounts: vi.fn().mockResolvedValue({ data: { 10: 4 } }) } }));
vi.mock('@/lib/api/github', () => ({ githubApi: { listTestDataProfiles: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('@/lib/useProjectScope', () => ({ useHasScope: (scope: string) => scope === 'READ_TEST_RUNS' ? access.read : access.write }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/projects/7/test-runs/5/settings/jobs/alpha', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/ui/Select', () => ({
  Select: ({ value, onValueChange, disabled, children }: any) => <select value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>{children}</select>,
  SelectContent: ({ children }: any) => <>{children}</>, SelectGroup: ({ children }: any) => <>{children}</>,
  SelectTrigger: () => null, SelectValue: () => null, SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));
vi.mock('@/components/ui/ConfirmDialog', () => ({ default: ({ open, title, description, onConfirm, onCancel, loading }: any) => open ? <div role="dialog"><p>{title}</p>{description}<button disabled={loading} onClick={onConfirm}>Reassign and save</button><button onClick={onCancel}>Keep assignments</button></div> : null }));
vi.mock('@/components/test-cases/TestCaseSelectionExplorer', () => ({ default: (props: any) => {
  explorer.props = props;
  return <div><p data-testid="membership">{JSON.stringify({ ids: props.selected, rows: props.outlineSelections })}</p>
    <button disabled={props.disabled} onClick={() => { props.onOutlineSelectionsChange({ 2: [0, 1] }); props.onChange([1, 2]); }}>Take Beta row</button>
    <button disabled={props.disabled} onClick={() => { props.onOutlineSelectionsChange({ 2: [2] }); props.onChange([2]); }}>Change Alpha selection</button>
    <button disabled={props.disabled} onClick={() => props.onChange([])}>Remove all scenarios</button>
  </div>;
} }));

const cases = [
  { id: 1, folderId: 10, content: 'Scenario: one' },
  { id: 2, folderId: 10, content: 'Scenario Outline: choose <role>\n Given <role>\n Examples:\n | role |\n | admin |\n | viewer |\n | staff |' },
  { id: 3, folderId: 10, content: 'Scenario: three' },
] as any;
function config() {
  const base = buildDefaultExecutionLayout('7');
  const env = [{ key: 'NV_QA_TEST_DATA', value: 'demo' }, { key: 'NV_SYSTEM_ID', value: 'checkout' }];
  base.jobs = [
    { ...base.jobs[0], id: 'alpha', name: 'Alpha', env, assignments: [{ testCaseId: 1 }, { testCaseId: 2, rowIndexes: [0] }] },
    { ...base.jobs[0], id: 'beta', name: 'Beta', env, assignments: [{ testCaseId: 2, rowIndexes: [1] }, { testCaseId: 3 }] },
  ];
  return { testRunId: 5, version: 3, name: 'Checkout run', description: 'Preserve this description', testSuiteId: 9, testSuiteName: 'Regression', testSuiteWorkflowId: 8, workflow: { id: 8, githubRepoName: null }, availableWorkflows: [], branch: 'release', commit: 'abc123', executionLayout: finalizeExecutionLayoutForSave(base, '7', 'api'), testCaseIds: [1, 2, 3], outlineSelections: [{ testCaseId: 2, rowIndexes: [0, 1] }] } as any;
}
function renderPage(jobId = 'alpha') { return render(<TestRunJobSettings projectId={7} runId={5} jobId={jobId} />); }
async function loaded() { await screen.findByRole('heading', { name: 'Job settings: Alpha' }); }

beforeEach(() => {
  vi.clearAllMocks(); access.read = true; access.write = true;
  getRun.mockResolvedValue({ data: { id: 5, projectId: 7, executionMode: 'automated' } });
  getConfiguration.mockResolvedValue({ data: config() });
  getCase.mockImplementation(async (id: number) => ({ data: cases.find((entry: any) => entry.id === id) }));
  saveConfiguration.mockImplementation(async (_id: number, payload: any) => ({ data: { ...config(), ...payload, version: payload.expectedVersion + 1 } }));
  window.confirm = vi.fn().mockReturnValue(false);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Shareable job settings', () => {
  it('switches directly to another job and loads its saved fields and selection', async () => {
    const view = renderPage(); await loaded();
    const picker = within(screen.getByRole('navigation', { name: 'Job navigation' })).getByRole('combobox');
    expect(within(picker).getByRole('option', { name: /Beta/ })).toBeTruthy();
    fireEvent.change(picker, { target: { value: 'beta' } });
    expect(push).toHaveBeenCalledWith('/projects/7/test-runs/5/settings/jobs/beta');
    expect(window.confirm).not.toHaveBeenCalled();
    expect(saveConfiguration).not.toHaveBeenCalled();
    view.rerender(<TestRunJobSettings projectId={7} runId={5} jobId="beta" />);
    await screen.findByRole('heading', { name: 'Job settings: Beta' });
    expect((screen.getByLabelText('Job name') as HTMLInputElement).value).toBe('Beta');
    expect(screen.getByTestId('membership').textContent).toBe('{"ids":[2,3],"rows":{"2":[1]}}');
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('preserves the draft when switching is cancelled and navigates only after confirmation', async () => {
    renderPage(); await loaded();
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'Draft Alpha' } });
    const picker = within(screen.getByRole('navigation', { name: 'Job navigation' })).getByRole('combobox');
    fireEvent.change(picker, { target: { value: 'beta' } });
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Job name') as HTMLInputElement).value).toBe('Draft Alpha');
    expect((picker as HTMLSelectElement).value).toBe('alpha');
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.change(picker, { target: { value: 'beta' } });
    expect(push).toHaveBeenCalledWith('/projects/7/test-runs/5/settings/jobs/beta');
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it('allows readers to switch jobs and URL-encodes persisted legacy identities', async () => {
    access.write = false;
    const configuration = config();
    configuration.executionLayout.jobs[1].id = 'legacy-job:1:Job%202';
    getConfiguration.mockResolvedValue({ data: configuration });
    renderPage(); await loaded();
    const picker = within(screen.getByRole('navigation', { name: 'Job navigation' })).getByRole('combobox');
    expect((picker as HTMLSelectElement).disabled).toBe(false);
    fireEvent.change(picker, { target: { value: 'legacy-job:1:Job%202' } });
    expect(push).toHaveBeenCalledWith('/projects/7/test-runs/5/settings/jobs/legacy-job%3A1%3AJob%25202');
  });

  it('opens and saves a legacy job ID containing an encoded name', async () => {
    const configuration = config();
    configuration.executionLayout.jobs[0].id = 'legacy-job:0:Job%201';
    configuration.executionLayout.jobs[0].name = 'Job 1';
    getConfiguration.mockResolvedValue({ data: configuration });
    renderPage('legacy-job:0:Job%201');
    await screen.findByRole('heading', { name: 'Job settings: Job 1' });
    expect(screen.getByTestId('membership').textContent).toBe('{"ids":[1,2],"rows":{"2":[0]}}');
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'Renamed job' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    await screen.findByText('Saved. Changes apply to future new builds.');
    expect(saveConfiguration.mock.calls[0][1].executionLayout.jobs[0]).toMatchObject({ id: 'legacy-job:0:Job%201', name: 'Renamed job' });
  });

  it('loads the exact saved job and outline membership without the run tabs', async () => {
    renderPage(); await loaded();
    expect((screen.getByLabelText('Job name') as HTMLInputElement).value).toBe('Alpha');
    expect(screen.getByTestId('membership').textContent).toBe('{"ids":[1,2],"rows":{"2":[0]}}');
    expect(explorer.props.knownTestCases).toHaveLength(3);
    expect(explorer.props.caseAnnotations[2]).toContain('Beta');
    expect(explorer.props.rowAnnotations['2:1']).toContain('Beta');
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Results' })).toBeNull();
    expect(screen.getByRole('link', { name: /Back to run settings/ }).getAttribute('href')).toBe('/projects/7/test-runs/5/settings');
  });

  it('saves this job and run membership together, preserving unrelated configuration', async () => {
    renderPage(); await loaded();
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'Renamed Alpha' } });
    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'P3' } });
    fireEvent.change(screen.getByLabelText('NV_SYSTEM_ID *'), { target: { value: 'billing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change Alpha selection' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    await screen.findByText('Saved. Changes apply to future new builds.');
    const [runId, payload] = saveConfiguration.mock.calls[0];
    expect(runId).toBe(5);
    expect(payload).toMatchObject({ expectedVersion: 3, name: 'Checkout run', description: 'Preserve this description', branch: 'release', commit: 'abc123', testSuiteWorkflowId: 8, testCaseIds: [2, 3], outlineSelections: [{ testCaseId: 2, rowIndexes: [1, 2] }] });
    expect(payload.executionLayout.jobs.find((job: any) => job.id === 'alpha')).toMatchObject({ name: 'Renamed Alpha', phase: 'P3', assignments: [{ testCaseId: 2, rowIndexes: [2] }] });
    expect(payload.executionLayout.jobs.find((job: any) => job.id === 'alpha').env).toContainEqual({ key: 'NV_SYSTEM_ID', value: 'billing' });
    expect(payload.executionLayout.jobs.find((job: any) => job.id === 'beta')).toEqual(config().executionLayout.jobs[1]);
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'Alpha again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    await waitFor(() => expect(saveConfiguration).toHaveBeenLastCalledWith(5, expect.objectContaining({ expectedVersion: 4 })));
  });

  it('requires explicit confirmation before reassigning another job’s scenarios', async () => {
    renderPage(); await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Take Beta row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    expect(screen.getByRole('dialog').textContent).toContain('Beta');
    expect(saveConfiguration).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep assignments' }));
    expect(saveConfiguration).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reassign and save' }));
    await screen.findByText('Saved. Changes apply to future new builds.');
    expect(saveConfiguration.mock.calls[0][1].executionLayout.jobs.find((job: any) => job.id === 'beta').assignments).toEqual([{ testCaseId: 3 }]);
  });

  it('retains draft state on 409 and requires confirmation before reloading', async () => {
    saveConfiguration.mockRejectedValueOnce(new ApiError(409, 'Configuration changed since it was opened.'));
    renderPage(); await loaded();
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'My unsaved Alpha' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    await screen.findByText('Configuration changed');
    expect((screen.getByLabelText('Job name') as HTMLInputElement).value).toBe('My unsaved Alpha');
    fireEvent.click(screen.getByRole('button', { name: 'Reload latest settings' }));
    expect(getConfiguration).toHaveBeenCalledTimes(1);
    vi.mocked(window.confirm).mockReturnValue(true);
    const latest = config(); latest.version = 8; latest.executionLayout.jobs[0].name = 'Server Alpha';
    getConfiguration.mockResolvedValue({ data: latest });
    fireEvent.click(screen.getByRole('button', { name: 'Reload latest settings' }));
    await screen.findByRole('heading', { name: 'Job settings: Server Alpha' });
    expect((screen.getByLabelText('Job name') as HTMLInputElement).value).toBe('Server Alpha');
  });

  it('protects unsaved links, refresh and Cancel, and does not write on Cancel', async () => {
    renderPage(); await loaded();
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'Draft' } });
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    screen.getByRole('link', { name: /Back to run settings/ }).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const unload = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(push).not.toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(push).toHaveBeenCalledWith('/projects/7/test-runs/5/settings');
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it('shows saved fields to readers while disabling editing and selection', async () => {
    access.write = false; renderPage(); await loaded();
    expect(screen.queryByRole('button', { name: 'Save job' })).toBeNull();
    expect(explorer.props.disabled).toBe(true);
    expect(screen.getByLabelText('Job name').closest('fieldset')?.disabled).toBe(true);
    expect(screen.getByTestId('membership').textContent).toContain('"rows":{"2":[0]}');
  });

  it('rejects project/run mismatches before loading the configuration', async () => {
    getRun.mockResolvedValue({ data: { id: 5, projectId: 99, executionMode: 'automated' } });
    renderPage(); await screen.findByText('This automated test run is not available in this project.');
    expect(getConfiguration).not.toHaveBeenCalled();
  });

  it('does not fetch protected data when read permission is missing', () => {
    access.read = false; renderPage(); expect(screen.getByText(/do not have permission/)).toBeTruthy();
    expect(getRun).not.toHaveBeenCalled();
  });

  it('handles a deleted or invalid job explicitly', async () => {
    renderPage('deleted-job'); await screen.findByText('Job not found. It may have been deleted.');
    expect(screen.queryByRole('button', { name: 'Save job' })).toBeNull();
  });

  it('restores the same job from a direct link after rename and reorder', async () => {
    const next = config(); next.executionLayout.jobs[0].name = 'Alpha renamed'; next.executionLayout.jobs.reverse();
    getConfiguration.mockResolvedValue({ data: next }); renderPage();
    await screen.findByRole('heading', { name: 'Job settings: Alpha renamed' });
    expect(screen.getByTestId('membership').textContent).toBe('{"ids":[1,2],"rows":{"2":[0]}}');
  });

  it('preserves required job configuration and empty-job validation', async () => {
    renderPage(); await loaded();
    fireEvent.change(screen.getByLabelText('NV_SYSTEM_ID *'), { target: { value: '' } });
    expect(screen.getByText('Alpha: NV_SYSTEM_ID is required.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save job' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove all scenarios' }));
    expect(screen.getByText('Job "Alpha" has no scenario assignments.')).toBeTruthy();
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it('blocks a duplicate Save while the first request is pending', async () => {
    let finish!: (value: unknown) => void;
    saveConfiguration.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    renderPage(); await loaded();
    fireEvent.change(screen.getByLabelText('Job name'), { target: { value: 'Next Alpha' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save job' }));
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }));
    expect(saveConfiguration).toHaveBeenCalledTimes(1);
    const payload = saveConfiguration.mock.calls[0][1];
    await act(async () => finish({ data: { ...config(), ...payload, version: 4 } }));
    await screen.findByText('Saved. Changes apply to future new builds.');
  });
});
