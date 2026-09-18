import { describe, it, expect } from 'vitest';
import type { Folder } from '@/types';
import {
  buildDescendantFolderIdMap,
  buildFolderPathLabels,
  collectDescendantFolderIds,
  folderAncestorChain,
  findFolderNode,
  rollUpFolderCounts,
} from './folder-counts';

function folder(id: number, children: Folder[] = []): Folder {
  return {
    id,
    name: `Folder ${id}`,
    projectId: 1,
    testSuiteId: 1,
    parentId: null,
    position: 0,
    children,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
}

describe('rollUpFolderCounts', () => {
  it('returns an empty map for an empty tree', () => {
    expect(rollUpFolderCounts([], { 1: 5 })).toEqual({});
  });

  it('reports direct counts for leaf folders', () => {
    expect(rollUpFolderCounts([folder(1), folder(2)], { 1: 3, 2: 7 })).toEqual({ 1: 3, 2: 7 });
  });

  it('counts folders missing from the map as zero', () => {
    expect(rollUpFolderCounts([folder(1)], {})).toEqual({ 1: 0 });
  });

  it('adds descendants to their ancestors at every level', () => {
    const tree = [folder(1, [folder(2, [folder(3)]), folder(4)])];
    expect(rollUpFolderCounts(tree, { 1: 1, 2: 2, 3: 4, 4: 8 })).toEqual({
      1: 15,
      2: 6,
      3: 4,
      4: 8,
    });
  });

  it('ignores counts for folders outside the tree', () => {
    expect(rollUpFolderCounts([folder(1)], { 1: 2, 99: 100 })).toEqual({ 1: 2 });
  });
});

describe('folderAncestorChain', () => {
  const tree = [folder(1, [folder(2, [folder(3)])]), folder(4)];

  it('returns the path from the root down to the folder', () => {
    expect(folderAncestorChain(tree, 3)).toEqual([1, 2, 3]);
  });

  it('returns just the folder for a root', () => {
    expect(folderAncestorChain(tree, 4)).toEqual([4]);
  });

  it('returns nothing for a folder outside the tree', () => {
    expect(folderAncestorChain(tree, 99)).toEqual([]);
  });
});

describe('findFolderNode', () => {
  const tree = [folder(1, [folder(2, [folder(3)])])];

  it('finds a nested folder', () => {
    expect(findFolderNode(tree, 3)?.id).toBe(3);
  });

  it('returns null when absent', () => {
    expect(findFolderNode(tree, 99)).toBeNull();
  });
});

describe('collectDescendantFolderIds', () => {
  const flat = [
    { id: 1, name: 'Api', parentId: null },
    { id: 2, name: 'Auto Resize', parentId: 1 },
    { id: 3, name: 'Auto Resize VN', parentId: 2 },
  ] as Folder[];

  it('includes the root and every descendant', () => {
    expect([...collectDescendantFolderIds(flat, 1)].sort()).toEqual([1, 2, 3]);
    expect([...collectDescendantFolderIds(flat, 2)].sort()).toEqual([2, 3]);
    expect([...collectDescendantFolderIds(flat, 3)].sort()).toEqual([3]);
  });
});

describe('buildDescendantFolderIdMap', () => {
  it('maps every folder to its subtree', () => {
    const flat = [
      { id: 1, name: 'Api', parentId: null },
      { id: 2, name: 'Auto Resize', parentId: 1 },
      { id: 3, name: 'Auto Resize VN', parentId: 2 },
    ] as Folder[];

    const map = buildDescendantFolderIdMap(flat);
    expect([...(map.get(1) ?? [])].sort()).toEqual([1, 2, 3]);
    expect([...(map.get(2) ?? [])].sort()).toEqual([2, 3]);
  });
});

describe('buildFolderPathLabels', () => {
  it('builds breadcrumb labels for nested folders', () => {
    const flat = [
      { id: 1, name: 'Api', parentId: null },
      { id: 2, name: 'Auto Resize', parentId: 1 },
      { id: 3, name: 'Auto Resize VN', parentId: 2 },
    ] as Folder[];

    const labels = buildFolderPathLabels(flat);
    expect(labels.get(1)).toBe('Api');
    expect(labels.get(2)).toBe('Api / Auto Resize');
    expect(labels.get(3)).toBe('Api / Auto Resize / Auto Resize VN');
  });
});
