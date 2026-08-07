import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDuplicateTitleCheck, DUPLICATE_TITLE_DEBOUNCE_MS } from './useDuplicateTitleCheck';

const { mockFindTitleConflicts } = vi.hoisted(() => ({ mockFindTitleConflicts: vi.fn() }));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { findTitleConflicts: mockFindTitleConflicts },
}));

const conflict = { id: 7, refId: 'PAY-42', title: 'Login works' };

describe('useDuplicateTitleCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockFindTitleConflicts.mockResolvedValue({ data: [conflict] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports duplicates after the debounce elapses', async () => {
    const { result } = renderHook(() => useDuplicateTitleCheck(1, 'Login works'));

    expect(mockFindTitleConflicts).not.toHaveBeenCalled();
    expect(result.current.checking).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(mockFindTitleConflicts).toHaveBeenCalledWith(1, 'Login works', undefined);
    expect(result.current.duplicates).toEqual([conflict]);
    expect(result.current.checking).toBe(false);
  });

  it('issues one request for a burst of keystrokes', async () => {
    const { rerender } = renderHook(({ title }) => useDuplicateTitleCheck(1, title), {
      initialProps: { title: 'Log' },
    });

    rerender({ title: 'Login' });
    rerender({ title: 'Login works' });

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(mockFindTitleConflicts).toHaveBeenCalledTimes(1);
    expect(mockFindTitleConflicts).toHaveBeenCalledWith(1, 'Login works', undefined);
  });

  it('trims the title before looking it up', async () => {
    renderHook(() => useDuplicateTitleCheck(1, '  Login works  '));

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(mockFindTitleConflicts).toHaveBeenCalledWith(1, 'Login works', undefined);
  });

  it('excludes the test case being renamed', async () => {
    renderHook(() => useDuplicateTitleCheck(1, 'Renamed', { excludeId: 7, savedTitle: 'Old' }));

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(mockFindTitleConflicts).toHaveBeenCalledWith(1, 'Renamed', 7);
  });

  it('makes no request for an empty title', async () => {
    const { result } = renderHook(() => useDuplicateTitleCheck(1, '   '));

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(mockFindTitleConflicts).not.toHaveBeenCalled();
    expect(result.current.checking).toBe(false);
    expect(result.current.duplicates).toEqual([]);
  });

  it('makes no request while the title is unchanged in edit mode', async () => {
    renderHook(() =>
      useDuplicateTitleCheck(1, '  login WORKS ', { excludeId: 7, savedTitle: 'Login works' }),
    );

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(mockFindTitleConflicts).not.toHaveBeenCalled();
  });

  it('clears duplicates when the title is edited back to the saved one', async () => {
    const { result, rerender } = renderHook(
      ({ title }) => useDuplicateTitleCheck(1, title, { excludeId: 7, savedTitle: 'Original' }),
      { initialProps: { title: 'Login works' } },
    );

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });
    expect(result.current.duplicates).toEqual([conflict]);

    rerender({ title: 'Original' });

    expect(result.current.duplicates).toEqual([]);
  });

  it('drops a stale response that resolves after a newer one', async () => {
    let resolveFirst: (v: unknown) => void = () => {};
    mockFindTitleConflicts.mockReturnValueOnce(new Promise((r) => { resolveFirst = r; }));

    const { result, rerender } = renderHook(({ title }) => useDuplicateTitleCheck(1, title), {
      initialProps: { title: 'First' },
    });

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    mockFindTitleConflicts.mockResolvedValue({ data: [] });
    rerender({ title: 'Second' });
    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    // The first lookup lands last; its result belongs to a title that's gone.
    await act(async () => {
      resolveFirst({ data: [conflict] });
    });

    expect(result.current.duplicates).toEqual([]);
  });

  it('treats a failed lookup as no duplicates so saving is never blocked', async () => {
    mockFindTitleConflicts.mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useDuplicateTitleCheck(1, 'Login works'));

    await act(async () => {
      vi.advanceTimersByTime(DUPLICATE_TITLE_DEBOUNCE_MS);
    });

    expect(result.current.checking).toBe(false);
    expect(result.current.duplicates).toEqual([]);
  });
});
