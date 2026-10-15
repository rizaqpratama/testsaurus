import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { RepairQaReview } from './RepairQaReview';
import type { AutomationRepairJobView } from '@testsaurus/shared';
const calls = vi.hoisted(() => ({
  review: vi.fn(),
  clarify: vi.fn(),
  revise: vi.fn(),
  followUp: vi.fn(),
}));
vi.mock('@/lib/api/automation-repairs', () => ({
  automationRepairsApi: calls,
}));
const job = {
  id: 1,
  attemptCount: 1,
  status: 'patch_ready',
  publicationStatus: 'published',
  publicationCommit: 'a'.repeat(40),
  proposalDigest: 'b'.repeat(64),
  patchDiff: 'patch',
  failures: [{ itemId: 7, refId: 'TC-7', title: 'Loads' }],
  decisionContext: {
    context: null,
    sources: [],
    comparisons: [],
    limitations: [],
  },
} as unknown as AutomationRepairJobView;
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe('QA review controls', () => {
  it('requires a human validation note and clears reuse when the proposal changes', () => {
    const { rerender } = render(<RepairQaReview runId={116} job={job} />);
    fireEvent.change(screen.getByLabelText('Review explanation'), {
      target: { value: 'QA agrees' },
    });
    fireEvent.change(screen.getByLabelText('QA validation'), {
      target: { value: 'passed' },
    });
    expect(
      (
        screen.getByRole('button', {
          name: 'Save QA review',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText('Validation command or note'), {
      target: { value: 'Ran the scenario locally' },
    });
    expect(
      (
        screen.getByRole('button', {
          name: 'Save QA review',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByText('Clarify the expected behavior'));
    const reuseLabel =
      'Save expectation for future repairs in this run and matching context';
    fireEvent.click(screen.getByLabelText(reuseLabel));
    rerender(<RepairQaReview runId={116} job={{ ...job, attemptCount: 2 }} />);
    expect(
      (screen.getByLabelText(reuseLabel) as HTMLInputElement).checked,
    ).toBe(false);
  });
  it('records a change request for the exact proposal without automatically revising', async () => {
    calls.review.mockResolvedValue({ data: job });
    render(<RepairQaReview runId={116} job={job} />);
    fireEvent.change(screen.getByLabelText('Verdict'), {
      target: { value: 'request_changes' },
    });
    fireEvent.change(screen.getByLabelText('Review explanation'), {
      target: { value: 'Preserve the approved heading requirement' },
    });
    expect(calls.review).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save QA review' }));
    await waitFor(() =>
      expect(calls.review).toHaveBeenCalledWith(
        116,
        1,
        expect.objectContaining({
          attemptNumber: 1,
          patchDigest: job.proposalDigest,
          publicationCommit: job.publicationCommit,
          verdict: 'request_changes',
          validation: 'not_run',
          itemIds: [7],
        }),
      ),
    );
    expect(calls.revise).not.toHaveBeenCalled();
  });
  it('requires an explicit revision click using the current feedback identifier', async () => {
    calls.revise.mockResolvedValue({ data: job });
    render(
      <RepairQaReview
        runId={116}
        job={{
          ...job,
          reviews: [
            {
              id: 8,
              attemptNumber: 1,
              verdict: 'request_changes',
              createdAt: '2026-10-14',
              explanation: 'Keep the expectation',
              patchDigest: job.proposalDigest!,
              userId: 5,
            } as never,
          ],
        }}
      />,
    );
    expect(calls.revise).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Revise fix using this feedback' }),
    );
    await waitFor(() => expect(calls.revise).toHaveBeenCalledWith(116, 1, 8));
  });
  it('keeps a stale-review error visible and does not queue work', async () => {
    calls.review.mockRejectedValue(
      new Error('This proposal changed; refresh before reviewing'),
    );
    render(<RepairQaReview runId={116} job={job} />);
    fireEvent.change(screen.getByLabelText('Review explanation'), {
      target: { value: 'Review' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save QA review' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'This proposal changed',
    );
    expect(calls.revise).not.toHaveBeenCalled();
  });
  it('only saves reusable expectations when QA explicitly selects reuse', async () => {
    calls.clarify.mockResolvedValue({ data: job });
    render(<RepairQaReview runId={116} job={job} />);
    fireEvent.click(screen.getByText('Clarify the expected behavior'));
    fireEvent.change(screen.getByLabelText('Expected behavior'), {
      target: { value: 'Exact heading is required' },
    });
    fireEvent.change(
      screen.getByLabelText('Requirement or QA decision supporting it'),
      { target: { value: 'Criteria v3' } },
    );
    fireEvent.click(
      screen.getByLabelText(
        'Save expectation for future repairs in this run and matching context',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save clarification' }));
    await waitFor(() =>
      expect(calls.clarify).toHaveBeenCalledWith(
        116,
        1,
        expect.objectContaining({
          saveForReuse: true,
          itemIds: [7],
          basis: 'Criteria v3',
        }),
      ),
    );
  });
});
