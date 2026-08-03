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
    bambooBuild: null,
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
        makeExecution({ id: 101, executionIndex: 2, status: 'pending', trigger: 'bamboo', bambooBuild: { buildNumber: '42' } }),
        makeExecution({ id: 100, executionIndex: 1 }),
      ],
      meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' },
    });
    render(
      <ExecutionHistoryPanel runId={1} currentExecutionId={101} selectedExecutionId={101} onSelect={() => {}} />,
    );
    expect(await screen.findByText('Execution #2')).toBeTruthy();
    expect(screen.getByText('Execution #1')).toBeTruthy();
    expect(screen.getByText('current')).toBeTruthy();
    expect(screen.getByText('Bamboo #42')).toBeTruthy();
    expect(screen.getAllByText((_, el) => (el?.textContent ?? '') === '3/3 executed · 2 passed · 1 failed').length).toBeGreaterThan(0);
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
    fireEvent.click(await screen.findByText('Execution #1'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 100, executionIndex: 1 }));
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
    expect(await screen.findByText('Execution #1')).toBeTruthy();
    // Fully paginated — no more "Show older".
    expect(screen.queryByText('Show older')).toBeNull();
  });
});
