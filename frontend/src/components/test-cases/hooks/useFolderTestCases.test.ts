import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFolderTestCases } from './useFolderTestCases';
import type { TestCase } from '@/types';

const { mockListByFolder, mockGetTestCaseCounts } = vi.hoisted(() => ({
  mockListByFolder: vi.fn(),
  mockGetTestCaseCounts: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { listByFolder: mockListByFolder },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTestCaseCounts: mockGetTestCaseCounts },
}));

const mockTc = (id: number, folderId: number): TestCase =>
  ({
    id,
    title: `TC ${id}`,
    folderId,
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
  } as TestCase);

describe('useFolderTestCases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts with the initial counts and no loaded folders', () => {
    const { result } = renderHook(() => useFolderTestCases(1, { 1: 5 }));
    expect(result.current.counts).toEqual({ 1: 5 });
    expect(result.current.loadedTests.size).toBe(0);
  });

  it("loadFolder fetches and stores that folder's test cases", async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTc(1, 10)] });
    const { result } = renderHook(() => useFolderTestCases(1, {}));

    await act(async () => {
      await result.current.loadFolder(10);
    });

    expect(mockListByFolder).toHaveBeenCalledWith(10, { page: 1, limit: 1000 });
    expect(result.current.loadedTests.get(10)).toEqual([mockTc(1, 10)]);
    expect(result.current.loadingFolderIds.has(10)).toBe(false);
  });

  it('marks a folder as failed when the fetch rejects', async () => {
    mockListByFolder.mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() => useFolderTestCases(1, {}));

    await act(async () => {
      await result.current.loadFolder(10);
    });

    expect(result.current.failedFolderIds.has(10)).toBe(true);
    expect(result.current.loadedTests.has(10)).toBe(false);
  });

  it('resyncs counts when initialCounts content changes, but not for a fresh-but-equal reference', () => {
    const { result, rerender } = renderHook(
      ({ counts }: { counts: Record<number, number> }) => useFolderTestCases(1, counts),
      { initialProps: { counts: { 1: 5 } as Record<number, number> } },
    );
    expect(result.current.counts).toEqual({ 1: 5 });

    // A brand new object literal with identical content must not be treated as
    // a "change" (this is what caused the infinite render loop when the effect
    // was keyed on the object reference instead of its content). Assert
    // reference stability (toBe), not just value equality (toEqual) — a
    // reference-keyed effect that happens to settle on an equal-content object
    // would still pass a toEqual-only check, so it wouldn't actually catch a
    // regression back to reference-based comparison.
    const countsBeforeRerender = result.current.counts;
    rerender({ counts: { 1: 5 } });
    expect(result.current.counts).toBe(countsBeforeRerender);

    // A genuinely different value must still resync: new content AND a new
    // object reference (proving the effect actually re-ran this time).
    rerender({ counts: { 1: 7, 2: 3 } });
    expect(result.current.counts).toEqual({ 1: 7, 2: 3 });
    expect(result.current.counts).not.toBe(countsBeforeRerender);
  });

  it('refreshLoadedFolders re-fetches counts and every already-loaded folder', async () => {
    mockListByFolder.mockResolvedValue({ data: [] });
    mockGetTestCaseCounts.mockResolvedValue({ data: { 10: 2, 20: 1 } });
    const { result } = renderHook(() => useFolderTestCases(1, {}));

    await act(async () => {
      await result.current.loadFolder(10);
    });
    mockListByFolder.mockClear();

    await act(async () => {
      await result.current.refreshLoadedFolders([20]);
    });

    expect(mockGetTestCaseCounts).toHaveBeenCalledWith(1);
    expect(mockListByFolder).toHaveBeenCalledWith(10, { page: 1, limit: 1000 });
    expect(mockListByFolder).toHaveBeenCalledWith(20, { page: 1, limit: 1000 });
    expect(result.current.counts).toEqual({ 10: 2, 20: 1 });
  });

  describe('loadFolders', () => {
    it('fetches only the folders not already loaded and returns the merged map', async () => {
      mockListByFolder.mockImplementation((folderId: number) =>
        Promise.resolve({ data: [{ id: folderId * 100, folderId }] }),
      );
      const { result } = renderHook(() => useFolderTestCases(1, {}));

      await act(async () => {
        await result.current.loadFolder(10);
      });
      mockListByFolder.mockClear();

      let merged: Map<number, unknown[]> | undefined;
      await act(async () => {
        merged = (await result.current.loadFolders([10, 20, 30])) as Map<number, unknown[]>;
      });

      // 10 was already loaded, so only the two new ones are fetched…
      expect(mockListByFolder).toHaveBeenCalledTimes(2);
      expect(mockListByFolder).toHaveBeenCalledWith(20, { page: 1, limit: 1000 });
      expect(mockListByFolder).toHaveBeenCalledWith(30, { page: 1, limit: 1000 });
      // …but the caller still gets all three back, which is the point: the
      // selection is built from this map, not from state on a later render.
      expect([...merged!.keys()].sort((a, b) => a - b)).toEqual([10, 20, 30]);
    });

    it('issues no request when every folder is already loaded', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      const { result } = renderHook(() => useFolderTestCases(1, {}));

      await act(async () => {
        await result.current.loadFolder(10);
      });
      mockListByFolder.mockClear();

      await act(async () => {
        await result.current.loadFolders([10]);
      });

      expect(mockListByFolder).not.toHaveBeenCalled();
    });

    it('records a failed folder without sinking the rest of the batch', async () => {
      mockListByFolder.mockImplementation((folderId: number) =>
        folderId === 20
          ? Promise.reject(new Error('network error'))
          : Promise.resolve({ data: [{ id: folderId * 100, folderId }] }),
      );
      const { result } = renderHook(() => useFolderTestCases(1, {}));

      let merged: Map<number, unknown[]> | undefined;
      await act(async () => {
        merged = (await result.current.loadFolders([10, 20])) as Map<number, unknown[]>;
      });

      expect(result.current.failedFolderIds.has(20)).toBe(true);
      expect(merged!.has(10)).toBe(true);
      expect(merged!.has(20)).toBe(false);
      expect(result.current.loadingFolderIds.size).toBe(0);
    });
  });
});
