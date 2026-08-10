import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useFolderPath, findFolderPath, clearFolderPathCache } from './useFolderPath';
import type { Folder } from '@/types';

const { mockGetTree, mockFoldersVersion } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
  mockFoldersVersion: { value: 0 },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTree: mockGetTree },
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: (s: { foldersVersion: number }) => unknown) =>
    selector({ foldersVersion: mockFoldersVersion.value }),
}));

const folder = (id: number, name: string, children: Folder[] = []): Folder =>
  ({ id, name, children, parentId: null, projectId: 1 } as unknown as Folder);

// Checkout > Payments > Refunds, plus a sibling root
const tree: Folder[] = [
  folder(1, 'Checkout', [folder(2, 'Payments', [folder(3, 'Refunds')])]),
  folder(4, 'Login'),
];

describe('findFolderPath', () => {
  it('returns the chain from root to the target, inclusive', () => {
    expect(findFolderPath(tree, 3)).toEqual([
      { id: 1, name: 'Checkout' },
      { id: 2, name: 'Payments' },
      { id: 3, name: 'Refunds' },
    ]);
  });

  it('returns a single segment for a root folder', () => {
    expect(findFolderPath(tree, 4)).toEqual([{ id: 4, name: 'Login' }]);
  });

  it('returns an empty chain for an unknown folder', () => {
    expect(findFolderPath(tree, 999)).toEqual([]);
  });

  it('tolerates nodes without a children array', () => {
    expect(findFolderPath([{ id: 5, name: 'Flat' } as unknown as Folder], 5)).toEqual([
      { id: 5, name: 'Flat' },
    ]);
  });
});

describe('useFolderPath', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearFolderPathCache();
    mockFoldersVersion.value = 0;
    mockGetTree.mockResolvedValue({ data: tree });
  });

  it('resolves the ancestor chain for a nested folder', async () => {
    const { result } = renderHook(() => useFolderPath(1, 3));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.path).toEqual([
      { id: 1, name: 'Checkout' },
      { id: 2, name: 'Payments' },
      { id: 3, name: 'Refunds' },
    ]);
    expect(mockGetTree).toHaveBeenCalledWith(1);
  });

  it('makes no request and reports no path for a root-level item', async () => {
    const { result } = renderHook(() => useFolderPath(1, null));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.path).toEqual([]);
    expect(mockGetTree).not.toHaveBeenCalled();
  });

  it('returns an empty path when the folder is not in the tree', async () => {
    const { result } = renderHook(() => useFolderPath(1, 999));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.path).toEqual([]);
  });

  it('shares one tree request across mounts', async () => {
    const first = renderHook(() => useFolderPath(1, 3));
    const second = renderHook(() => useFolderPath(1, 2));

    await waitFor(() => expect(first.result.current.loading).toBe(false));
    await waitFor(() => expect(second.result.current.loading).toBe(false));

    expect(mockGetTree).toHaveBeenCalledTimes(1);
    expect(second.result.current.path).toEqual([
      { id: 1, name: 'Checkout' },
      { id: 2, name: 'Payments' },
    ]);
  });

  it('refetches once foldersVersion changes', async () => {
    const { result, rerender } = renderHook(() => useFolderPath(1, 3));
    await waitFor(() => expect(result.current.loading).toBe(false));

    mockGetTree.mockResolvedValue({
      data: [folder(1, 'Checkout renamed', [folder(2, 'Payments', [folder(3, 'Refunds')])])],
    });
    mockFoldersVersion.value = 1;
    rerender();

    await waitFor(() => expect(result.current.path[0]?.name).toBe('Checkout renamed'));
    expect(mockGetTree).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed request', async () => {
    mockGetTree.mockRejectedValueOnce(new Error('boom'));
    const failed = renderHook(() => useFolderPath(1, 3));
    await waitFor(() => expect(failed.result.current.loading).toBe(false));
    expect(failed.result.current.path).toEqual([]);

    const retried = renderHook(() => useFolderPath(1, 3));
    await waitFor(() => expect(retried.result.current.path).toHaveLength(3));
    expect(mockGetTree).toHaveBeenCalledTimes(2);
  });
});
