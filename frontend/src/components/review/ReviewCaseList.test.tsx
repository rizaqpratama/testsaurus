import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewCaseList from './ReviewCaseList';
import ReviewAnomalyPage from './ReviewAnomalyPage';
import { Scope } from '@/lib/scopes';
import { useAppStore } from '@/store';
import ContentArea from '@/components/layout/ContentArea';

const { list, run, runs, promote, getCase, state, push, replace, router } = vi.hoisted(() => {
  const push = vi.fn();
  const replace = vi.fn();
  return {
    list: vi.fn(), run: vi.fn(), runs: vi.fn(), promote: vi.fn(), getCase: vi.fn(), push, replace, router: { push, replace },
    state: { writable: true, pathname: '/projects/1/review-anomaly/stale', search: 'executionId=999', listeners: new Set<() => void>() },
  };
});
vi.mock('@/lib/api/review', () => ({ reviewApi: { list, run, runs, promote } }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { get: getCase } }));
vi.mock('@/components/test-cases/TestCaseDetail', () => ({
  default: ({ testCase }: { testCase: { title: string; automationTestCoverage: string } }) => <div data-testid="preview-detail">{testCase.title}: {testCase.automationTestCoverage}</div>,
}));
vi.mock('@/lib/useProjectScope', () => ({ useHasScope: (scope: string) => scope !== Scope.WRITE_TEST_CASES || state.writable }));
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (listener: () => void) => { state.listeners.add(listener); return () => { state.listeners.delete(listener); }; };
  return {
    useRouter: () => router,
    usePathname: () => useSyncExternalStore(subscribe, () => state.pathname),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => state.search)),
  };
});

function navigate(href: string) {
  const url = new URL(href, 'http://localhost:3000');
  state.pathname = url.pathname;
  state.search = url.search.slice(1);
  state.listeners.forEach((listener) => listener());
}

const makeCase = (id: number) => ({ id, refId: `TC-${id}`, title: `Case ${id}`, automationTestCoverage: 'stale', runCount: 1,
  runs: [{ id: 10, name: 'Main automation', branch: 'main', executionMode: 'automated', outlineRowIndexes: null }] });
const page = (ids = [1, 2], overrides = {}) => ({ data: ids.map(makeCase), meta: { total: ids.length, page: 1, limit: 100, pages: 1 }, ...overrides });

beforeEach(() => {
  vi.resetAllMocks();
  useAppStore.setState(useAppStore.getInitialState());
  state.writable = true;
  state.pathname = '/projects/1/review-anomaly/stale';
  state.search = 'executionId=999';
  push.mockImplementation(navigate);
  replace.mockImplementation(navigate);
  list.mockResolvedValue(page());
  run.mockResolvedValue({ ...page(), run: { id: 10, name: 'Run ten', executionMode: 'automated' } });
  runs.mockResolvedValue({ data: [], meta: { total: 0, page: 1, pages: 0, limit: 100 } });
  promote.mockResolvedValue({ data: { results: [{ id: 1, status: 'success' }] } });
  getCase.mockResolvedValue({ data: { id: 1, projectId: 1, title: 'Case 1', automationTestCoverage: 'stale' } });
});
afterEach(cleanup);

describe('Review case list', () => {
  it.each([
    { label: 'workspace stale', queue: 'stale' as const, runId: undefined, mode: 'automated' },
    { label: 'workspace multiple-measured', queue: 'multiple-measured-runs' as const, runId: undefined, mode: 'automated' },
    { label: 'automated run Review', queue: 'stale' as const, runId: 10, mode: 'automated' },
    { label: 'manual run Review', queue: 'stale' as const, runId: 10, mode: 'manual' },
  ])('opens $label case links in Split View without navigating', async ({ queue, runId, mode }) => {
    if (runId) {
      state.pathname = '/projects/1/test-runs/10/review';
      run.mockResolvedValue({ ...page(), run: { id: 10, name: 'Run ten', executionMode: mode } });
    }
    render(<ReviewCaseList projectId={1} queue={queue} runId={runId} />);
    const first = await screen.findByRole('link', { name: 'TC-1 Case 1' });
    fireEvent.click(first);
    expect(useAppStore.getState().splitView).toMatchObject({ open: true, testCaseId: 1, projectId: 1 });
    fireEvent.click(screen.getByRole('link', { name: 'TC-2 Case 2' }));
    expect(useAppStore.getState().splitView.testCaseId).toBe(2);
    expect(push).not.toHaveBeenCalled();
    expect(state.search).toBe('executionId=999');
    expect(first.getAttribute('href')).toBe('/projects/1/test-cases/1');
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])('preserves normal browser navigation for modified activation %j', async (modifiers) => {
    render(<ReviewCaseList projectId={1} />);
    const link = await screen.findByRole('link', { name: 'TC-1 Case 1' });
    fireEvent.click(link, modifiers);
    expect(useAppStore.getState().splitView.open).toBe(false);
    expect(link.getAttribute('href')).toBe('/projects/1/test-cases/1');
  });

  it('preserves selection and expanded run details when the preview opens and closes', async () => {
    state.search = 'q=Case&page=2';
    list.mockResolvedValue(page([1, 2], { meta: { total: 200, page: 2, limit: 100, pages: 2 } }));
    render(<ContentArea><ReviewCaseList projectId={1} /></ContentArea>);
    fireEvent.click(await screen.findByLabelText('Select TC-2'));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect 1 automated run for TC-1' }));
    const trigger = screen.getByRole('link', { name: 'TC-1 Case 1' });
    fireEvent.click(trigger);
    expect(await screen.findByTestId('preview-detail')).toBeTruthy();
    expect(screen.getByText('1 selected')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Affected runs for TC-1' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close split view' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close split view' }));
    expect(screen.queryByTestId('preview-detail')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect((screen.getByLabelText('Select TC-2') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('region', { name: 'Affected runs for TC-1' })).toBeTruthy();
    expect(state.search).toBe('q=Case&page=2');
    expect((screen.getByRole('searchbox', { name: 'Search cases' }) as HTMLInputElement).value).toBe('Case');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('refreshes the preview coverage after promotion while removing the successful queue row', async () => {
    getCase.mockResolvedValueOnce({ data: { id: 1, projectId: 1, title: 'Case 1', automationTestCoverage: 'stale' } })
      .mockResolvedValueOnce({ data: { id: 1, projectId: 1, title: 'Case 1', automationTestCoverage: 'auto' } });
    list.mockResolvedValueOnce(page([1, 2])).mockResolvedValue(page([2]));
    render(<ContentArea><ReviewCaseList projectId={1} /></ContentArea>);
    fireEvent.click(await screen.findByRole('link', { name: 'TC-1 Case 1' }));
    expect(await screen.findByText('Case 1: stale')).toBeTruthy();
    const caseRow = screen.getAllByTestId('review-case-row')[0];
    fireEvent.click(within(caseRow).getByRole('button', { name: 'Promote to Auto' }));
    expect(await screen.findByText('Case 1: auto')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('link', { name: 'TC-1 Case 1' })).toBeNull());
    expect(useAppStore.getState().splitView.open).toBe(true);
    expect(getCase).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close split view' }));
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Search cases' }));
  });

  it('rechecks preview coverage after a lost promotion response', async () => {
    getCase.mockResolvedValueOnce({ data: { id: 1, projectId: 1, title: 'Case 1', automationTestCoverage: 'stale' } })
      .mockResolvedValueOnce({ data: { id: 1, projectId: 1, title: 'Case 1', automationTestCoverage: 'auto' } });
    promote.mockRejectedValueOnce(new Error('Response lost'));
    render(<ContentArea><ReviewCaseList projectId={1} /></ContentArea>);
    fireEvent.click(await screen.findByRole('link', { name: 'TC-1 Case 1' }));
    expect(await screen.findByText('Case 1: stale')).toBeTruthy();
    fireEvent.click(within(screen.getAllByTestId('review-case-row')[0]).getByRole('button', { name: 'Promote to Auto' }));
    expect(await screen.findByText('Case 1: auto')).toBeTruthy();
    expect(await screen.findByText('Response lost')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry 1 failed cases' })).toBeTruthy();
  });
  it('defaults to 100 and shows current source details and affected run links', async () => {
    render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('TC-1')).toBeTruthy();
    expect(list).toHaveBeenCalledWith(1, 'stale', { page: 1, limit: 100, q: '' }, expect.any(AbortSignal));
    expect(screen.queryByLabelText('Cases per page')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Coverage' })).toBeTruthy();
    expect(screen.getAllByText('stale')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Main automation' })).toBeNull();
    expect(runs).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect 1 automated run for TC-1' }));
    expect(screen.getAllByRole('link', { name: 'Main automation' })[0].getAttribute('href')).toBe('/projects/1/test-runs/10');
    fireEvent.click(screen.getByRole('button', { name: 'Inspect 1 automated run for TC-1' }));
    expect(screen.queryByRole('link', { name: 'Main automation' })).toBeNull();
  });

  it('selects only this page and submits explicitly selected IDs', async () => {
    list.mockResolvedValue(page([1, 2], { meta: { total: 200, page: 1, limit: 100, pages: 2 } }));
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByLabelText('Select this page'));
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Promote selected to Auto' }));
    await waitFor(() => expect(promote).toHaveBeenCalledWith(1, [1, 2]));
    expect(await screen.findByText('Promotion results')).toBeTruthy();
  });

  it('clears selection on pagination and search', async () => {
    list.mockImplementation((_pid, _queue, query) => Promise.resolve(page(query.page === 2 ? [3] : [1, 2], {
      meta: { total: 200, page: query.page, limit: query.limit, pages: 2 },
    })));
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByLabelText('Select TC-1'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('TC-3')).toBeTruthy();
    expect(screen.getByText('0 selected')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Select TC-3'));
    fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'Outline' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(1, 'stale', { page: 1, limit: 100, q: 'Outline' }, expect.any(AbortSignal)));
    await waitFor(() => expect(screen.getByText('0 selected')).toBeTruthy());
  });

  it('keeps partial-failure details and retries only failed IDs', async () => {
    promote.mockResolvedValueOnce({ data: { results: [
      { id: 1, status: 'success' }, { id: 2, status: 'failed', reason: 'Temporary failure' },
      { id: 3, status: 'skipped', reason: 'No longer stale' },
    ] } }).mockResolvedValueOnce({ data: { results: [{ id: 2, status: 'success' }] } });
    list.mockResolvedValueOnce(page([1, 2, 3])).mockResolvedValue(page([2]));
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByLabelText('Select this page'));
    fireEvent.click(screen.getByRole('button', { name: 'Promote selected to Auto' }));
    expect(await screen.findByText('1 promoted · 1 skipped · 1 failed')).toBeTruthy();
    expect(screen.getByText(/Temporary failure/)).toBeTruthy();
    expect(screen.getByText(/No longer stale/)).toBeTruthy();
    await screen.findByText('TC-2');
    fireEvent.click(screen.getByRole('button', { name: 'Retry 1 failed cases' }));
    await waitFor(() => expect(promote).toHaveBeenLastCalledWith(1, [2]));
    await waitFor(() => expect(screen.getByText('2 promoted · 1 skipped · 0 failed')).toBeTruthy());
    expect(screen.getByText(/No longer stale/)).toBeTruthy();
    expect(list.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('retains retryable IDs after a lost mutation response', async () => {
    promote.mockRejectedValueOnce(new Error('Network unavailable'));
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByLabelText('Select TC-1'));
    fireEvent.click(screen.getByRole('button', { name: 'Promote selected to Auto' }));
    expect(await screen.findByText('Network unavailable')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Retry 1 failed cases' })).toBeTruthy();
  });

  it('allows readers to inspect stale cases without exposing editing controls', async () => {
    state.writable = false;
    render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('TC-1')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Promote/ })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'TC-1 Case 1' }));
    expect(useAppStore.getState().splitView).toMatchObject({ open: true, testCaseId: 1, projectId: 1 });
  });

  it('keeps the duplicate tab read-only and explains no measured runs', async () => {
    list.mockResolvedValue(page([], { measuredRunCount: 0 }));
    render(<ReviewCaseList projectId={1} queue="multiple-measured-runs" />);
    expect(await screen.findByText('No measured automated runs')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Measurement settings' }).getAttribute('href')).toBe('/projects/1/settings/automation-reporting');
    expect(screen.queryByRole('button', { name: /Promote/ })).toBeNull();
  });

  it('shows retryable load failures instead of stale content', async () => {
    list.mockRejectedValueOnce(new Error('Forbidden')).mockResolvedValueOnce(page());
    render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('Forbidden')).toBeTruthy();
    expect(screen.queryByText('TC-1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('TC-1')).toBeTruthy();
  });

  it('loads full affected-run lists on demand', async () => {
    const tc = { ...makeCase(1), runCount: 4 };
    list.mockResolvedValue({ ...page([1]), data: [tc] });
    runs.mockResolvedValue({ data: [{ id: 20, name: 'Fourth run', branch: 'feature', executionMode: 'automated', outlineRowIndexes: [1, 3] }],
      meta: { total: 4, page: 1, pages: 1, limit: 100 } });
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Inspect 4 automated runs for TC-1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Inspect all 4 runs' }));
    expect(await screen.findByText('Fourth run')).toBeTruthy();
    expect(screen.getByText('Branch: feature · Outline rows: 2, 4')).toBeTruthy();
    expect(runs).toHaveBeenCalledWith(1, 'stale', 1, 1, expect.any(AbortSignal));
  });

  it('separates multiple affected runs while keeping each branch and configuration with its run', async () => {
    const affectedRuns = [
      { ...makeCase(1).runs[0], name: 'Daily regression', branch: 'master' },
      { ...makeCase(1).runs[0], id: 11, name: 'Debug', branch: 'repair-smoke-errors' },
    ];
    list.mockResolvedValue({ ...page([1]), data: [{ ...makeCase(1), runCount: 2, runs: affectedRuns }] });
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Inspect 2 automated runs for TC-1' }));
    const details = screen.getByRole('region', { name: 'Affected runs for TC-1' });
    const entries = within(details).getAllByRole('listitem');
    expect(entries).toHaveLength(2);
    expect(details.querySelectorAll('[data-slot="separator"]')).toHaveLength(1);
    for (const [index, entry] of entries.entries()) {
      expect(within(entry).getByRole('link', { name: affectedRuns[index].name })).toBeTruthy();
      expect(within(entry).getByText(`Branch: ${affectedRuns[index].branch}`)).toBeTruthy();
      expect(within(entry).getByRole('link', { name: 'Run configuration' }).getAttribute('href')).toBe(`/projects/1/test-runs/${affectedRuns[index].id}/settings`);
    }
  });

  it('retains full run-list pagination behind the compact count', async () => {
    list.mockResolvedValue({ ...page([1]), data: [{ ...makeCase(1), runCount: 105 }] });
    runs.mockImplementation((_pid, _queue, _caseId, page) => Promise.resolve({
      data: [{ id: page, name: `Run page ${page}`, branch: 'main', executionMode: 'automated', outlineRowIndexes: null }],
      meta: { total: 105, page, limit: 100, pages: 2 },
    }));
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Inspect 105 automated runs for TC-1' }));
    expect(runs).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect all 105 runs' }));
    expect(await screen.findByText('Run page 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next runs' }));
    expect(await screen.findByText('Run page 2')).toBeTruthy();
    expect(runs).toHaveBeenLastCalledWith(1, 'stale', 1, 2, expect.any(AbortSignal));
    fireEvent.click(screen.getByRole('button', { name: 'Previous runs' }));
    expect(await screen.findByText('Run page 1')).toBeTruthy();
  });

  it('keeps affected-run errors retryable after expansion', async () => {
    list.mockResolvedValue({ ...page([1]), data: [{ ...makeCase(1), runCount: 4 }] });
    runs.mockRejectedValueOnce(new Error('Runs temporarily unavailable')).mockResolvedValueOnce({
      data: makeCase(1).runs, meta: { total: 1, page: 1, limit: 100, pages: 1 },
    });
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Inspect 4 automated runs for TC-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect all 4 runs' }));
    expect(await screen.findByText('Runs temporarily unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry runs' }));
    expect(await screen.findByRole('link', { name: 'Main automation' })).toBeTruthy();
  });

  it('shows compact duplicate rows and measured context without edit controls', async () => {
    list.mockResolvedValue({ ...page([1]), data: [{ ...makeCase(1), automationTestCoverage: 'auto', runCount: 2 }] });
    render(<ReviewCaseList projectId={1} queue="multiple-measured-runs" />);
    expect(await screen.findByText('auto')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect 2 measured runs for TC-1' }));
    expect(screen.getByRole('region', { name: 'Affected runs for TC-1' })).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Promote/ })).toBeNull();
  });

  it('loads per-run Review independently of historical query strings or result components', async () => {
    state.pathname = '/projects/1/test-runs/10/review';
    render(<ReviewCaseList projectId={1} runId={10} />);
    expect(await screen.findByText('Run ten')).toBeTruthy();
    expect(run).toHaveBeenCalledWith(1, 10, { page: 1, limit: 100, q: '' }, expect.any(AbortSignal));
    expect(list).not.toHaveBeenCalled();
    expect(screen.getByTestId('test-run-tab-review').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('test-run-tab-results').getAttribute('href')).toBe('/projects/1/test-runs/10?executionId=999');
    expect(screen.queryByTestId('result-filters')).toBeNull();
    expect(screen.queryByRole('button', { name: /Promote/ })).toBeNull();
  });

  it('shows Results / Review but not Settings on manual run deep links', async () => {
    state.pathname = '/projects/1/test-runs/10/review';
    run.mockResolvedValue({ ...page(), run: { id: 10, name: 'Manual run', executionMode: 'manual' } });
    render(<ReviewCaseList projectId={1} runId={10} />);
    expect(await screen.findByText('Manual run')).toBeTruthy();
    expect(screen.getByTestId('test-run-tab-results')).toBeTruthy();
    expect(screen.getByTestId('test-run-tab-review')).toBeTruthy();
    expect(screen.queryByTestId('test-run-tab-settings')).toBeNull();
  });

  it('uses current-execution wording for an empty manual Review', async () => {
    state.pathname = '/projects/1/test-runs/10/review';
    run.mockResolvedValue({ ...page([]), run: { id: 10, name: 'Manual run', executionMode: 'manual' } });
    render(<ReviewCaseList projectId={1} runId={10} />);
    expect(await screen.findByText("No source cases in this run's current execution have stale coverage.")).toBeTruthy();
    expect(screen.queryByText(/qualifying run configuration/)).toBeNull();
  });

  it('uses saved-configuration wording for an empty automated Review', async () => {
    state.pathname = '/projects/1/test-runs/10/review';
    run.mockResolvedValue({ ...page([]), run: { id: 10, name: 'Automated run', executionMode: 'automated' } });
    render(<ReviewCaseList projectId={1} runId={10} />);
    expect(await screen.findByText("No source cases in this run's saved next-execution configuration have stale coverage.")).toBeTruthy();
  });

  it('restores search and page from a shared URL while ignoring a legacy page size', async () => {
    state.search = 'executionId=999&q=Outline&page=2&limit=25';
    list.mockResolvedValue(page([3], { meta: { total: 252, page: 2, limit: 100, pages: 3 } }));
    const view = render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('TC-3')).toBeTruthy();
    expect(list).toHaveBeenCalledWith(1, 'stale', { q: 'Outline', page: 2, limit: 100 }, expect.any(AbortSignal));
    expect((screen.getByLabelText('Search cases') as HTMLInputElement).value).toBe('Outline');
    expect(screen.queryByLabelText('Cases per page')).toBeNull();
    expect(screen.getByText('101–101 of 252 cases')).toBeTruthy();
    view.unmount();
    render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('TC-3')).toBeTruthy();
    expect((screen.getByLabelText('Search cases') as HTMLInputElement).value).toBe('Outline');
  });

  it('writes search and page changes to URL history without losing execution selection', async () => {
    list.mockImplementation((_pid, _queue, query) => Promise.resolve(page([1], { meta: { total: 200, ...query, pages: 4 } })));
    render(<ReviewCaseList projectId={1} />);
    await screen.findByText('TC-1');
    fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'Outline' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(push).toHaveBeenLastCalledWith('/projects/1/review-anomaly/stale?executionId=999&q=Outline', { scroll: false }));
    await screen.findByText('TC-1');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(push).toHaveBeenLastCalledWith('/projects/1/review-anomaly/stale?executionId=999&q=Outline&page=2', { scroll: false }));
    expect(state.search).not.toContain('limit=');
  });

  it('restores query and clears selection on browser back/forward navigation', async () => {
    list.mockImplementation((_pid, _queue, query) => Promise.resolve(page(query.page === 2 ? [3] : [1], { meta: { total: 200, ...query, pages: 2 } })));
    render(<ReviewCaseList projectId={1} />);
    fireEvent.click(await screen.findByLabelText('Select TC-1'));
    act(() => navigate('/projects/1/review-anomaly/stale?q=Different&page=2&limit=50'));
    expect(await screen.findByText('TC-3')).toBeTruthy();
    expect(screen.getByText('0 selected')).toBeTruthy();
    expect((screen.getByLabelText('Search cases') as HTMLInputElement).value).toBe('Different');
    fireEvent.click(screen.getByLabelText('Select TC-3'));
    act(() => navigate('/projects/1/review-anomaly/stale?executionId=999'));
    expect(await screen.findByText('TC-1')).toBeTruthy();
    expect(screen.getByText('0 selected')).toBeTruthy();
    expect((screen.getByLabelText('Search cases') as HTMLInputElement).value).toBe('');
    expect(list).toHaveBeenLastCalledWith(1, 'stale', { page: 1, limit: 100, q: '' }, expect.any(AbortSignal));
  });

  it('replaces a no-longer-existing last page after refresh rather than trapping history', async () => {
    state.search = 'executionId=999&page=2&limit=25';
    list.mockResolvedValueOnce(page([1], { meta: { total: 101, page: 2, limit: 100, pages: 2 } }))
      .mockResolvedValue(page([], { meta: { total: 0, page: 1, limit: 100, pages: 0 } }));
    render(<ReviewCaseList projectId={1} />);
    await screen.findByText('TC-1');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('No stale cases to review')).toBeTruthy();
    expect(replace).toHaveBeenCalledWith('/projects/1/review-anomaly/stale?executionId=999', { scroll: false });
    expect(screen.getByText('0 cases')).toBeTruthy();
  });

  it('shows accurate ranges for fixed 100-case pages and a partial last page', async () => {
    list.mockImplementation((_pid, _queue, query) => {
      const start = (query.page - 1) * 100 + 1;
      const length = Math.min(100, 253 - start);
      return Promise.resolve(page(Array.from({ length }, (_, index) => start + index), {
        meta: { total: 252, page: query.page, limit: 100, pages: 3 },
      }));
    });
    render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('1–100 of 252 cases')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('101–200 of 252 cases')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('201–252 of 252 cases')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('101–200 of 252 cases')).toBeTruthy();
    expect(list.mock.calls.every((call) => call[2].limit === 100)).toBe(true);
  });

  it('uses singular wording for one result', async () => {
    list.mockResolvedValue(page([1]));
    render(<ReviewCaseList projectId={1} />);
    expect(await screen.findByText('1–1 of 1 case')).toBeTruthy();
  });

  it('restores the correct workspace tab from a direct URL', () => {
    state.pathname = '/projects/1/review-anomaly/multiple-measured-runs';
    render(<ReviewAnomalyPage projectId={1}>Queue content</ReviewAnomalyPage>);
    expect(screen.getByRole('link', { name: 'Test Cases in Multiple Measured Runs' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Stale Test Cases With Run' }).getAttribute('aria-current')).toBeNull();
  });
});
