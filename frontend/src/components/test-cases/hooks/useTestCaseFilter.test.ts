import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  useTestCaseFilter,
  EMPTY_FILTER,
  FILTER_PAGE_SIZE,
  FILTER_MAX_PAGES,
} from './useTestCaseFilter';
import type { TestCase } from '@/types';

const { mockSearch } = vi.hoisted(() => ({ mockSearch: vi.fn() }));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { search: mockSearch },
}));

const mockTc = (id: number): TestCase =>
  ({
    id,
    title: `TC ${id}`,
    folderId: 1,
    projectId: 1,
    status: 'draft',
    priority: 'medium',
    automationTestCoverage: 'manual',
    isEmbedded: false,
    sequence: 1,
    tags: [],
    metadata: [],
    content: '',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
  }) as TestCase;

/** One backend page. */
const pageOf = (ids: number[], page: number, pages: number, total: number) => ({
  data: ids.map(mockTc),
  meta: { page, limit: FILTER_PAGE_SIZE, total, pages },
});

describe('useTestCaseFilter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not fetch until the filter is applied', () => {
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'login' });
    });

    expect(mockSearch).not.toHaveBeenCalled();
    expect(result.current.results).toBeNull();
    expect(result.current.applied).toBeNull();
  });

  it('issues a single request when the results fit one page', async () => {
    mockSearch.mockResolvedValue(pageOf([1, 2], 1, 1, 2));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'login' });
    });
    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockSearch).toHaveBeenCalledTimes(1);
    expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, page: 1, limit: FILTER_PAGE_SIZE, q: 'login' });
    expect(result.current.results).toHaveLength(2);
    expect(result.current.total).toBe(2);
  });

  it('follows meta.pages to completion and concatenates every page', async () => {
    mockSearch
      .mockResolvedValueOnce(pageOf([1, 2], 1, 3, 6))
      .mockResolvedValueOnce(pageOf([3, 4], 2, 3, 6))
      .mockResolvedValueOnce(pageOf([5, 6], 3, 3, 6));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'login' });
    });
    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockSearch).toHaveBeenCalledTimes(3);
    expect(result.current.results?.map((tc) => tc.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.current.loadedCount).toBe(6);
    expect(result.current.capped).toBe(false);
  });

  it('sends only the filter groups that narrow', async () => {
    mockSearch.mockResolvedValue(pageOf([1], 1, 1, 1));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({
        q: '  login  ',
        status: ['active'],
        priority: [],
        coverage: ['auto'],
        tags: ['smoke'],
        metadata: [{ key: 'env', value: 'prod' }],
      });
    });
    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockSearch).toHaveBeenCalledWith({
      projectId: 1,
      page: 1,
      limit: FILTER_PAGE_SIZE,
      q: 'login',
      status: ['active'],
      automationTestCoverage: ['auto'],
      tags: ['smoke'],
      metadata: [{ key: 'env', value: 'prod' }],
    });
  });

  it('applies with no filter set, loading the whole project', async () => {
    mockSearch.mockResolvedValue(pageOf([1, 2, 3], 1, 1, 3));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    // No q, no groups — just the project and the page window.
    expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, page: 1, limit: FILTER_PAGE_SIZE });
    expect(result.current.applied).not.toBeNull();
    expect(result.current.results).toHaveLength(3);
  });

  it('stops at the page cap and reports it rather than truncating silently', async () => {
    // Claims far more pages than the cap allows.
    mockSearch.mockResolvedValue(pageOf([1], 1, 999, 99_999));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'a' });
    });
    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockSearch).toHaveBeenCalledTimes(FILTER_MAX_PAGES);
    expect(result.current.capped).toBe(true);
  });

  it('surfaces an error instead of reporting an empty result set', async () => {
    mockSearch.mockRejectedValue(new Error('Search backend unavailable'));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'login' });
    });
    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('Search backend unavailable');
  });

  it('discards a run that was superseded mid-flight', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    mockSearch
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValue(pageOf([9], 1, 1, 1));

    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'first' });
    });
    act(() => {
      result.current.apply();
    });

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'second' });
    });
    act(() => {
      result.current.apply();
    });

    await waitFor(() => expect(result.current.results?.map((tc) => tc.id)).toEqual([9]));

    // The stale first run lands late and must not overwrite the newer results.
    await act(async () => {
      resolveFirst(pageOf([1, 2, 3], 1, 1, 3));
      await Promise.resolve();
    });

    expect(result.current.results?.map((tc) => tc.id)).toEqual([9]);
  });

  it('clear returns the tree to its unfiltered state', async () => {
    mockSearch.mockResolvedValue(pageOf([1], 1, 1, 1));
    const { result } = renderHook(() => useTestCaseFilter(1));

    act(() => {
      result.current.setDraft({ ...EMPTY_FILTER, q: 'login' });
    });
    act(() => {
      result.current.apply();
    });
    await waitFor(() => expect(result.current.results).not.toBeNull());

    act(() => {
      result.current.clear();
    });

    expect(result.current.applied).toBeNull();
    expect(result.current.results).toBeNull();
    expect(result.current.draft).toEqual(EMPTY_FILTER);
  });
});
