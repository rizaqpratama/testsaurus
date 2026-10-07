import { describe, expect, it } from 'vitest';
import {
  buildFolderTree,
  collectExpandableFolderIds,
  flattenTestCaseTreeRows,
  folderBranchHasVisibleCases,
} from './test-case-tree-rows';

const folders = [
  { id: 1, name: 'Auth', parentId: null },
  { id: 2, name: 'Checkout', parentId: null },
  { id: 3, name: 'Api', parentId: null },
  { id: 4, name: 'Nested', parentId: 3 },
] as any;

const testCases = [
  { id: 11, title: 'Login', folderId: 1 },
  { id: 31, title: 'Resize', folderId: 4 },
] as any;

describe('test-case-tree-rows', () => {
  it('builds a folder tree and flattens visible rows', () => {
    const tree = buildFolderTree([...folders]);
    const folderIdsWithCases = new Set([1, 4]);
    const expandedFolders = new Set([1, 3, 4]);
    const rows = flattenTestCaseTreeRows({
      tree,
      testCases: [...testCases],
      folderIdsWithCases,
      expandedFolders,
      expandedOutlineCases: new Set(),
      outlineRowsById: new Map(),
      descendantFolderIds: new Map([
        [1, new Set([1])],
        [2, new Set([2])],
        [3, new Set([3, 4])],
        [4, new Set([4])],
      ]),
    });

    expect(rows.some((row) => row.type === 'folder' && row.folderId === 1)).toBe(true);
    expect(rows.some((row) => row.type === 'case' && row.testCase.id === 11)).toBe(true);
    expect(rows.some((row) => row.type === 'case' && row.testCase.id === 31)).toBe(true);
    expect(rows.some((row) => row.type === 'folder' && row.folderId === 2)).toBe(false);
  });

  it('omits collapsed folder descendants', () => {
    const tree = buildFolderTree([...folders]);
    const folderIdsWithCases = new Set([1, 4]);
    const rows = flattenTestCaseTreeRows({
      tree,
      testCases: [...testCases],
      folderIdsWithCases,
      expandedFolders: new Set([3]),
      expandedOutlineCases: new Set(),
      outlineRowsById: new Map(),
      descendantFolderIds: new Map([
        [3, new Set([3, 4])],
        [4, new Set([4])],
      ]),
    });

    expect(rows.some((row) => row.type === 'case' && row.testCase.id === 31)).toBe(false);
  });

  it('collects expandable folder ids for visible branches', () => {
    const tree = buildFolderTree([...folders]);
    const folderIdsWithCases = new Set([4]);
    expect(folderBranchHasVisibleCases(tree[2], folderIdsWithCases)).toBe(true);
    expect(collectExpandableFolderIds(tree, folderIdsWithCases)).toEqual([3, 4]);
  });
});
