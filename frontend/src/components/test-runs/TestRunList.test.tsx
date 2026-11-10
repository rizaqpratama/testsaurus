import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within, act } from '@testing-library/react';
import TestRunList from './TestRunList';

const { getMeasurement, updateMeasurement, access } = vi.hoisted(() => ({ getMeasurement: vi.fn(), updateMeasurement: vi.fn(), access: { write: true } }));
vi.mock('@/lib/api/projects', () => ({ projectsApi: { getAutomationReportingRuns: getMeasurement, updateAutomationReportingRuns: updateMeasurement } }));
vi.mock('@/lib/useProjectScope', () => ({ useHasScope: () => access.write }));
beforeEach(() => { vi.resetAllMocks(); access.write = true; getMeasurement.mockResolvedValue({ data: [{ id: 101 }] }); });

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

afterEach(cleanup);

function createRun(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    name: 'Nightly Regression',
    description: 'Smoke and critical path checks',
    status: 'running',
    executionMode: 'automated',
    testSuiteWorkflowId: 7,
    testSuiteWorkflow: null,
    scopeFilter: undefined,
    createdAt: '2026-05-16T00:00:00.000Z',
    items: [
      { executionStatus: 'passed' },
      { executionStatus: 'failed' },
      { executionStatus: 'not_executed' },
    ],
    ...overrides,
  } as any;
}

describe('TestRunList', () => {
  it('updates row stars using scoped changes and the canonical selection returned by the server', async () => {
    render(<TestRunList runs={[createRun(), createRun({ id: 102, name: 'Other run' })]} projectId={7} onDelete={vi.fn()} />);
    const first = screen.getByRole('button', { name: 'Is measured: Nightly Regression' });
    const second = screen.getByRole('button', { name: 'Is measured: Other run' });
    await waitFor(() => expect((first as HTMLButtonElement).disabled).toBe(false));
    updateMeasurement.mockResolvedValueOnce({ data: [{ id: 101 }, { id: 102 }, { id: 999 }] });
    fireEvent.click(second);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(second.getAttribute('aria-pressed')).toBe('true'));
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(updateMeasurement).toHaveBeenLastCalledWith(7, [102], []);
    updateMeasurement.mockResolvedValueOnce({ data: [{ id: 102 }, { id: 999 }] });
    fireEvent.click(first);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(first.getAttribute('aria-pressed')).toBe('false'));
    expect(second.getAttribute('aria-pressed')).toBe('true');
    expect(updateMeasurement).toHaveBeenLastCalledWith(7, [], [101]);
  });

  it('prevents duplicate and overlapping row saves and retains state on failure', async () => {
    let reject!: (cause: Error) => void;
    updateMeasurement.mockImplementation(() => new Promise((_, fail) => { reject = fail; }));
    render(<TestRunList runs={[createRun(), createRun({ id: 102, name: 'Other run' })]} projectId={7} onDelete={vi.fn()} />);
    const first = screen.getByRole('button', { name: 'Is measured: Nightly Regression' }) as HTMLButtonElement;
    const second = screen.getByRole('button', { name: 'Is measured: Other run' }) as HTMLButtonElement;
    await waitFor(() => expect(first.disabled).toBe(false));
    fireEvent.click(first);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    expect(screen.getByTestId('confirm-dialog-confirm').textContent).toContain('Saving...');
    fireEvent.click(first); fireEvent.click(second);
    expect(updateMeasurement).toHaveBeenCalledTimes(1);
    expect(first.disabled).toBe(true); expect(second.disabled).toBe(true);
    reject(new Error('At most 50 test runs can be measured'));
    expect((await screen.findByRole('alert')).textContent).toContain('At most 50');
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(second.getAttribute('aria-pressed')).toBe('false');
    expect(first.disabled).toBe(false);
  });

  it('shows read-only measurement stars to users without write scope', async () => {
    access.write = false;
    render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);
    const star = screen.getByRole('button', { name: 'Is measured: Nightly Regression' }) as HTMLButtonElement;
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'));
    expect(star.disabled).toBe(true);
    fireEvent.click(star);
    expect(updateMeasurement).not.toHaveBeenCalled();
  });

  it('ignores a previous project save response after navigating to another project', async () => {
    let resolve!: (value: unknown) => void;
    updateMeasurement.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const view = render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);
    const star = screen.getByRole('button', { name: 'Is measured: Nightly Regression' }) as HTMLButtonElement;
    await waitFor(() => expect(star.disabled).toBe(false));
    fireEvent.click(star);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    getMeasurement.mockResolvedValue({ data: [{ id: 101 }] });
    view.rerender(<TestRunList runs={[createRun()]} projectId={8} onDelete={vi.fn()} />);
    await waitFor(() => expect(star.disabled).toBe(false));
    await act(async () => { resolve({ data: [] }); });
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'));
    expect(getMeasurement).toHaveBeenLastCalledWith(8);
  });

  it('shows filled and outlined stars beside automated run names using one project selection request', async () => {
    render(<TestRunList runs={[
      createRun(), createRun({ id: 102, name: 'Unmeasured automation' }),
      createRun({ id: 103, name: 'Manual checks', executionMode: 'manual' }),
    ]} projectId={7} onDelete={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Is measured: Nightly Regression' }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Is measured: Nightly Regression' }).getAttribute('aria-pressed')).toBe('true'));
    const measured = screen.getByRole('button', { name: 'Is measured: Nightly Regression' });
    const unmeasured = screen.getByRole('button', { name: 'Is measured: Unmeasured automation' });
    expect(measured.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
    expect(unmeasured.querySelector('svg')?.getAttribute('fill')).toBe('none');
    const nightly = screen.getByRole('link', { name: 'Nightly Regression' });
    expect(nightly.parentElement?.contains(measured)).toBe(true);
    expect(measured.compareDocumentPosition(nightly) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole('link', { name: 'Manual checks' }).parentElement!).queryByRole('button', { name: /Is measured/ })).toBeNull();
    expect(getMeasurement).toHaveBeenCalledTimes(1);
    expect(getMeasurement).toHaveBeenCalledWith(7);
  });

  it('reports unavailable measurement instead of incorrectly labeling runs as unmeasured, and retries', async () => {
    getMeasurement.mockRejectedValueOnce(new Error('offline'));
    render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);
    await screen.findByRole('alert');
    expect((screen.getByRole('button', { name: 'Is measured: Nightly Regression' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Is measured: Nightly Regression' }).title).toBe('Measurement state unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Is measured: Nightly Regression' }).getAttribute('aria-pressed')).toBe('true'));
  });

  it('reloads canonical measurement state when the project changes', async () => {
    const view = render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Is measured: Nightly Regression' }).getAttribute('aria-pressed')).toBe('true'));
    getMeasurement.mockResolvedValue({ data: [] });
    view.rerender(<TestRunList runs={[createRun()]} projectId={8} onDelete={vi.fn()} />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Is measured: Nightly Regression' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByRole('button', { name: 'Is measured: Nightly Regression' }).getAttribute('aria-pressed')).toBe('false');
    await waitFor(() => expect(getMeasurement).toHaveBeenLastCalledWith(8));
  });

  it('renders empty state when no runs are provided', () => {
    render(<TestRunList runs={[]} projectId={7} onDelete={vi.fn()} />);

    expect(screen.getByText('No test runs yet')).toBeTruthy();
    expect(screen.getByText('Create your first test run to start executing tests.')).toBeTruthy();
  });

  it('renders run details, provider badge, and execution summary', () => {
    render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);

    expect(screen.getByRole('link', { name: 'Nightly Regression' })).toBeTruthy();
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.getByText('3 TCs')).toBeTruthy();
    expect(screen.getByText('2/3 executed')).toBeTruthy();
    expect(screen.getByText('1 passed')).toBeTruthy();
    expect(screen.getByText('1 failed')).toBeTruthy();
  });

  it('calls onDelete with run id when delete button is clicked', () => {
    const onDelete = vi.fn();
    render(<TestRunList runs={[createRun({ id: 55 })]} projectId={7} onDelete={onDelete} />);

    fireEvent.click(screen.getByTestId('test-run-delete-55'));

    expect(onDelete).toHaveBeenCalledWith(55);
  });

  it('hides provider badge for manual runs', () => {
    render(<TestRunList runs={[createRun({ executionMode: 'manual' })]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.queryByText('GitHub')).toBeNull();
  });

  it('falls back to raw status for unknown status', () => {
    render(<TestRunList runs={[createRun({ status: 'queued_unknown' })]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.getByText('queued_unknown')).toBeTruthy();
  });

  it('shows no test cases text for empty items', () => {
    render(<TestRunList runs={[createRun({ items: [] })]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.getByText('No test cases')).toBeTruthy();
  });

  it('counts flattened Scenario Outline children when computing run progress', () => {
    const twoRowOutline = [
      'Scenario Outline: feed',
      '  Given I feed <food>',
      '  Examples:',
      '  | food |',
      '  | apple |',
      '  | banana |',
    ].join('\n');
    const run = createRun({
      items: [
        {
          id: 10,
          executionStatus: 'not_executed',
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotSteps: { rawContent: twoRowOutline },
        },
        { id: 11, executionStatus: 'not_executed', parentOutlineId: 10, outlineIdx: 0, tcRefId: 'FEED#0' },
        { id: 12, executionStatus: 'not_executed', parentOutlineId: 10, outlineIdx: 1, tcRefId: 'FEED#1' },
        { executionStatus: 'passed' },
      ],
    });
    render(<TestRunList runs={[run]} projectId={7} onDelete={vi.fn()} />);

    // 2 outline rows + 1 plain = 3 total scenarios; 1 executed (the plain one).
    expect(screen.getByText('1/3 executed')).toBeTruthy();
    expect(screen.getByText('1 passed')).toBeTruthy();
  });

  it('counts each flattened outline child individually by status', () => {
    const twoRowOutline = [
      'Scenario Outline: feed',
      '  Given I feed <food>',
      '  Examples:',
      '  | food |',
      '  | apple |',
      '  | banana |',
    ].join('\n');
    const run = createRun({
      items: [
        {
          id: 20,
          executionStatus: 'completed',
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotSteps: { rawContent: twoRowOutline },
        },
        { id: 21, executionStatus: 'passed', parentOutlineId: 20, outlineIdx: 0, tcRefId: 'FEED#0' },
        { id: 22, executionStatus: 'failed', parentOutlineId: 20, outlineIdx: 1, tcRefId: 'FEED#1' },
        { executionStatus: 'passed' },
      ],
    });
    render(<TestRunList runs={[run]} projectId={7} onDelete={vi.fn()} />);

    // 3 scenarios total: 2 outline rows + 1 plain; all executed.
    expect(screen.getByText('3/3 executed')).toBeTruthy();
    expect(screen.getByText('2 passed')).toBeTruthy();
    expect(screen.getByText('1 failed')).toBeTruthy();
  });

  it('renders progress and badge directly from execution summary when items are omitted', () => {
    const run = createRun({
      items: [],
      currentExecution: {
        summary: {
          total: 10,
          executed: 8,
          byExecutionStatus: { passed: 6, failed: 2, not_executed: 2 },
        },
      },
    });
    render(<TestRunList runs={[run]} projectId={7} onDelete={vi.fn()} />);

    expect(screen.getByText('8/10 executed')).toBeTruthy();
    expect(screen.getByText('6 passed')).toBeTruthy();
    expect(screen.getByText('2 failed')).toBeTruthy();
    expect(screen.getByText('10 TCs')).toBeTruthy();
  });

  it('renders created date footer', () => {
    render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.getByText(/Created/)).toBeTruthy();
  });
});
