import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TestRunExecution } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import { BuildAttemptHistory } from './BuildAttemptHistory';

vi.mock('@/lib/api/test-runs', () => ({ testRunsApi: { finishAttempt: vi.fn() } }));
afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const execution = { id: 100, attempts: [{ id: 'attempt-id', kind: 'rerun', attemptNumber: 1,
  status: 'reserved', selectedRefs: ['TC-1'], results: [], createdAt: '2026-10-26T00:00:00Z',
}] } as unknown as TestRunExecution;

it('lets QA release an interrupted current attempt and refreshes the build', async () => {
  vi.mocked(testRunsApi.finishAttempt).mockResolvedValue({ data: { finished: true } } as any);
  const refresh = vi.fn().mockResolvedValue(undefined);
  const { container } = render(<BuildAttemptHistory runId={1} execution={execution} onFinish={refresh} />);
  container.querySelector('details')!.open = true;
  expect(screen.getByText(/no queued or running workflow/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Mark attempt interrupted' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(testRunsApi.finishAttempt).toHaveBeenCalledWith(1, 100, 'attempt-id');
});

it('hides recovery for historical builds or readers without a mutation handler', () => {
  const { container } = render(<BuildAttemptHistory runId={1} execution={execution} />);
  container.querySelector('details')!.open = true;
  expect(screen.queryByRole('button', { name: 'Mark attempt interrupted' })).toBeNull();
});

it('shows a recovery failure without implying the attempt was closed', async () => {
  vi.mocked(testRunsApi.finishAttempt).mockRejectedValue(new Error('Cannot close attempt'));
  const refresh = vi.fn();
  const { container } = render(<BuildAttemptHistory runId={1} execution={execution} onFinish={refresh} />);
  container.querySelector('details')!.open = true;
  fireEvent.click(screen.getByRole('button', { name: 'Mark attempt interrupted' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Cannot close attempt'));
  expect(refresh).not.toHaveBeenCalled();
});
