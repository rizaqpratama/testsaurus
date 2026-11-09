import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import RunInvalidGherkinPanel from './RunInvalidGherkinPanel';
import { reviewApi } from '@/lib/api/review';

vi.mock('@/lib/api/review', () => ({ reviewApi: { runInvalidGherkin: vi.fn() } }));
vi.mock('@/store', () => ({ useAppStore: (selector: (s: unknown) => unknown) => selector({ openSplitView: vi.fn() }) }));

const run = { id: 14, name: 'Run', executionMode: 'manual' as const };

describe('RunInvalidGherkinPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists blocking cases with reference, title, reason and an open link', async () => {
    vi.mocked(reviewApi.runInvalidGherkin).mockResolvedValue({
      data: [{ id: 112, refId: 'TC-112', title: 'SF case creation', reason: 'Line 9: BLA BLA BLA' }],
      meta: { page: 1, limit: 100, total: 1, pages: 1 }, run,
    } as never);
    render(<RunInvalidGherkinPanel projectId={1} runId={14} />);
    expect(await screen.findByText('Line 9: BLA BLA BLA')).toBeTruthy();
    expect(screen.getByText('SF case creation')).toBeTruthy();
    expect(screen.getByRole('link', { name: /TC-112/ }).getAttribute('href')).toBe('/projects/1/test-cases/112');
    expect(reviewApi.runInvalidGherkin).toHaveBeenCalledWith(1, 14, { page: 1, limit: 100 }, expect.any(AbortSignal));
  });

  it('shows the empty state when nothing blocks the run', async () => {
    vi.mocked(reviewApi.runInvalidGherkin).mockResolvedValue({
      data: [], meta: { page: 1, limit: 100, total: 0, pages: 0 }, run,
    } as never);
    render(<RunInvalidGherkinPanel projectId={1} runId={14} />);
    await waitFor(() => expect(screen.getByText(/No invalid Gherkin/)).toBeTruthy());
  });
});
