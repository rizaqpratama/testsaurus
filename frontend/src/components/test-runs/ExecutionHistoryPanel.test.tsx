import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ExecutionHistoryPanel from './ExecutionHistoryPanel';

const { mockListExecutions } = vi.hoisted(() => ({
  mockListExecutions: vi.fn(),
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: { listExecutions: mockListExecutions },
}));

function makeExecution(overrides: Record<string, unknown> = {}) {
  return {
    id: 100,
    testRunId: 1,
    executionIndex: 1,
    status: 'completed',
    trigger: 'manual',
    summary: { total: 3, executed: 3, byExecutionStatus: { passed: 2, failed: 1 } },
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('ExecutionHistoryPanel', () => {
  it('shows a failed execution with passed cases and missing selected cases accurately', async () => {
    mockListExecutions.mockResolvedValue({ data: [
      makeExecution({ id: 101, executionIndex: 2, status: 'failed', summary: {
        total: 3, executed: 1, byExecutionStatus: { passed: 1, not_executed: 2 },
      } }),
      makeExecution(),
    ], meta: { page: 1, limit: 5, total: 2, pages: 1 } });
    render(<ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={() => {}} />);
    expect(await screen.findByRole('tab', { name: 'Execution #2 — Execution failed' })).toBeTruthy();
    expect(screen.getByText('1/3 executed · 1 passed · 2 not executed')).toBeTruthy();
  });
  it('omits the selected build counts when the page already shows them', async () => {
    mockListExecutions.mockResolvedValue({ data: [
      makeExecution({ id: 101, executionIndex: 2, summary: { total: 3, executed: 1, byExecutionStatus: { passed: 1, not_executed: 2 } } }),
      makeExecution(),
    ], meta: { page: 1, limit: 5, total: 2, pages: 1 } });
    render(<ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={() => {}} hideSelectedSummary />);
    await screen.findByRole('tab', { name: /Execution #2/ });
    expect(screen.queryByText('1/3 executed · 1 passed · 2 not executed')).toBeNull();
  });
  it('does not label a failed build as passed when failures are unattributed', async () => {
    mockListExecutions.mockResolvedValue({data: [
      makeExecution({id: 101, executionIndex: 2, status: 'failed', summary: {total: 1, executed: 1, byExecutionStatus: {passed: 1}},
        ingestDiagnostics: {driftedRefs: ['REF#0: conflict'], unattributedResults: [{tcRefId: 'REF#0', title: null, status: 'failed', reason: 'conflicting_results'}]}}),
      makeExecution(),
    ], meta: {page: 1, limit: 5, total: 2, pages: 1}});
    render(<ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={() => {}} />);
    expect(await screen.findByRole('tab', {name: 'Execution #2 — Report results need reconciliation'})).toBeTruthy();
  });

  it('renders nothing when there is only one build', async () => {
    mockListExecutions.mockResolvedValue({ data: [makeExecution()], meta: { page: 1, limit: 5, total: 1, pages: 1, timestamp: '' } });
    const { container } = render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={100} selectedExecutionId={100} onSelect={() => {}} />,
    );
    await waitFor(() => expect(mockListExecutions).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="execution-history-panel"]')).toBeNull();
  });

  it('lists builds newest first with current marker and summary chips', async () => {
    mockListExecutions.mockResolvedValue({
      data: [
        makeExecution({ id: 101, executionIndex: 2, status: 'pending', trigger: 'legacy' }),
        makeExecution({ id: 100, executionIndex: 1 }),
      ],
      meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' },
    });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={() => {}} />,
    );
    expect(await screen.findByText('#2')).toBeTruthy();
    expect(screen.getByText('#1')).toBeTruthy();
    expect(screen.getByText('current')).toBeTruthy();
    expect(screen.getByText('Legacy automation')).toBeTruthy();
    expect(screen.getAllByText((_, el) => (el?.textContent ?? '') === '3/3 executed · 2 passed · 1 failed').length).toBeGreaterThan(0);
  });

  it('renders builds as tabs with the selected one marked', async () => {
    mockListExecutions.mockResolvedValue({
      data: [makeExecution({ id: 101, executionIndex: 2 }), makeExecution({ id: 100, executionIndex: 1 })],
      meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' },
    });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={100} onSelect={() => {}} />,
    );
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true']);
  });

  it('selecting a build calls onSelect with the execution', async () => {
    const onSelect = vi.fn();
    mockListExecutions.mockResolvedValue({
      data: [
        makeExecution({ id: 101, executionIndex: 2 }),
        makeExecution({ id: 100, executionIndex: 1 }),
      ],
      meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' },
    });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={onSelect} />,
    );
    fireEvent.click(await screen.findByText('#1'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 100, executionIndex: 1 }));
  });

  it('labels each tab by outcome so the icon is distinguishable', async () => {
    mockListExecutions.mockResolvedValue({
      data: [
        makeExecution({ id: 104, executionIndex: 5, status: 'running', summary: { total: 4, executed: 2, byExecutionStatus: { passed: 2 } } }),
        makeExecution({ id: 103, executionIndex: 4, summary: { total: 2, executed: 2, byExecutionStatus: { failed: 2 } } }),
        makeExecution({ id: 102, executionIndex: 3, summary: { total: 3, executed: 3, byExecutionStatus: { passed: 2, failed: 1 } } }),
        makeExecution({ id: 101, executionIndex: 2, summary: { total: 3, executed: 3, byExecutionStatus: { passed: 3 } } }),
        makeExecution({ id: 100, executionIndex: 1, status: 'not_started', summary: { total: 3, executed: 0, byExecutionStatus: {} } }),
      ],
      meta: { page: 1, limit: 5, total: 5, pages: 1, timestamp: '' },
    });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={104} selectedExecutionId={104} onSelect={() => {}} />,
    );
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-label'))).toEqual([
      'Execution #5 — In progress',
      'Execution #4 — All scenarios failed',
      'Execution #3 — Some scenarios failed',
      'Execution #2 — All scenarios passed',
      'Execution #1 — Not run',
    ]);
  });

  it('shows a result tooltip while hovering a tab', async () => {
    mockListExecutions.mockResolvedValue({
      data: [
        makeExecution({ id: 101, executionIndex: 2 }),
        makeExecution({ id: 100, executionIndex: 1, summary: { total: 4, executed: 3, byExecutionStatus: { passed: 1, failed: 1, skipped: 1 } } }),
      ],
      meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' },
    });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={() => {}} />,
    );
    const tabs = await screen.findAllByRole('tab');
    fireEvent.mouseEnter(tabs[1]);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Execution #1 — Some scenarios failed');
    expect(tooltip.textContent).toContain('1 passed · 1 failed · 1 skipped · 1 not executed of 4');
    fireEvent.mouseLeave(tabs[1]);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows older builds page by page', async () => {
    mockListExecutions
      .mockResolvedValueOnce({
        data: [makeExecution({ id: 106, executionIndex: 7 }), makeExecution({ id: 105, executionIndex: 6 })],
        meta: { page: 1, limit: 5, total: 7, pages: 2, timestamp: '' },
      })
      .mockResolvedValueOnce({
        data: [makeExecution({ id: 100, executionIndex: 1 })],
        meta: { page: 2, limit: 5, total: 7, pages: 2, timestamp: '' },
      });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={106} selectedExecutionId={106} onSelect={() => {}} />,
    );
    fireEvent.click(await screen.findByText('Show older'));
    await waitFor(() => expect(mockListExecutions).toHaveBeenCalledWith(1, { page: 2, limit: 5 }));
    expect(await screen.findByText('#1')).toBeTruthy();
    // Fully paginated — no more "Show older".
    expect(screen.queryByText('Show older')).toBeNull();
  });
});
