import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTestCaseSearch } from './useTestCaseSearch';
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
    tags: [],
    metadata: [],
    content: '',
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
  } as TestCase);

describe('useTestCaseSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns null results when the query is empty', () => {
    const { result } = renderHook(() => useTestCaseSearch(1));
    expect(result.current.searchResults).toBeNull();
  });

  it('debounces and calls the search API 300ms after typing stops', async () => {
    mockSearch.mockResolvedValue({ data: [mockTc(1)] });
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    expect(mockSearch).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, q: 'login', limit: 100 });
    expect(result.current.searchResults).toEqual([mockTc(1)]);
  });

  it('marks results as truncated when exactly the result limit comes back', async () => {
    const fullPage = Array.from({ length: 100 }, (_, i) => mockTc(i));
    mockSearch.mockResolvedValue({ data: fullPage });
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(result.current.searchTruncated).toBe(true);
  });

  it('clears results when the query is cleared', async () => {
    mockSearch.mockResolvedValue({ data: [mockTc(1)] });
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(result.current.searchResults).not.toBeNull();

    act(() => {
      result.current.setSearchQuery('');
    });

    expect(result.current.searchResults).toBeNull();
  });

  it('does not resurrect stale results when cleared while a request is in flight', async () => {
    let resolveSearch: (value: { data: TestCase[] }) => void;
    mockSearch.mockReturnValue(
      new Promise((resolve) => {
        resolveSearch = resolve;
      }),
    );
    const { result } = renderHook(() => useTestCaseSearch(1));

    act(() => {
      result.current.setSearchQuery('login');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(mockSearch).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.setSearchQuery('');
    });
    expect(result.current.searchResults).toBeNull();

    await act(async () => {
      resolveSearch({ data: [mockTc(1)] });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.searchResults).toBeNull();
  });
});
