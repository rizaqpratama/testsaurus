import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import RestoreScopeDialog from './RestoreScopeDialog';

const { mockResolve } = vi.hoisted(() => ({ mockResolve: vi.fn() }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { resolveScope: mockResolve } }));

const removals = [
  { id: 1, testCaseId: 7, trashBatchId: 'b', kind: 'configured', testRunId: 3, testRunName: 'Nightly', jobName: null },
  { id: 2, testCaseId: 7, trashBatchId: 'b', kind: 'layout_assignment', testRunId: 3, testRunName: 'Nightly', jobName: 'Job 2' },
] as any;

describe('RestoreScopeDialog', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('closes straight away when everything was added back', async () => {
    mockResolve.mockResolvedValue({ data: { applied: 2, skipped: [] } });
    const onClose = vi.fn();
    render(<RestoreScopeDialog projectId={1} removals={removals} caseLabels={{ 7: 'TC-7 · Login' }} onClose={onClose} />);

    fireEvent.click(screen.getByTestId('restore-scope-apply'));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockResolve).toHaveBeenCalledWith(1, [1, 2], true);
  });

  it('keeps the dialog open to explain anything that no longer fit', async () => {
    mockResolve.mockResolvedValue({ data: { applied: 1, skipped: [{ id: 2, reason: 'The job "Job 2" no longer exists.' }] } });
    const onClose = vi.fn();
    render(<RestoreScopeDialog projectId={1} removals={removals} caseLabels={{ 7: 'TC-7 · Login' }} onClose={onClose} />);

    fireEvent.click(screen.getByTestId('restore-scope-apply'));

    const notes = await screen.findByTestId('restore-scope-skipped');
    expect(notes.textContent).toContain('TC-7 · Login — The job "Job 2" no longer exists.');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('restore-scope-done'));
    expect(onClose).toHaveBeenCalled();
  });

  it('dismisses everything without adding anything back', async () => {
    mockResolve.mockResolvedValue({ data: { applied: 0, skipped: [] } });
    render(<RestoreScopeDialog projectId={1} removals={removals} caseLabels={{}} onClose={vi.fn()} />);

    fireEvent.click(screen.getByTestId('restore-scope-skip'));

    await waitFor(() => expect(mockResolve).toHaveBeenCalledWith(1, [1, 2], false));
    expect(mockResolve).toHaveBeenCalledTimes(1);
  });
});
