import { describe, expect, it } from 'vitest';
import type { LayoutSelectionSlot, TestCase } from '@/types';
import { buildDescendantFolderIdMap } from '@/lib/folder-counts';
import {
  caseShowsOutlineChildren,
  collectDefaultExpandedAssignmentCases,
  collectDefaultExpandedAssignmentFolders,
  flattenAssignmentTreeRows,
  slotIndicesForAssignmentRow,
} from './assignment-tree-rows';

const folders = [
  { id: 1, name: 'Auth', parentId: null },
  { id: 2, name: 'Checkout', parentId: null },
  { id: 3, name: 'Api', parentId: null },
  { id: 4, name: 'Auto Resize', parentId: 3 },
  { id: 5, name: 'Auto Resize VN', parentId: 4 },
] as const;

const testCaseById = new Map<number, TestCase>([
  [10, { id: 10, refId: 'LP-1', title: 'Outline case', folderId: 5 } as TestCase],
  [11, { id: 11, refId: 'LP-2', title: 'Simple case', folderId: 5 } as TestCase],
  [20, { id: 20, refId: 'TC-20', title: 'Checkout', folderId: 2 } as TestCase],
]);

const slots: LayoutSelectionSlot[] = [
  { testCaseId: 10, outlineIdx: 0 },
  { testCaseId: 10, outlineIdx: 1 },
  { testCaseId: 11, outlineIdx: null },
  { testCaseId: 20, outlineIdx: null },
];

describe('assignment-tree-rows', () => {
  it('detects outline children for multi-row cases', () => {
    expect(caseShowsOutlineChildren([0, 1], slots)).toBe(true);
    expect(caseShowsOutlineChildren([2], slots)).toBe(false);
  });

  it('flattens folders, cases, and outline slots', () => {
    const expandedFolders = collectDefaultExpandedAssignmentFolders(folders as any, slots, testCaseById);
    const expandedCases = collectDefaultExpandedAssignmentCases(slots);
    const rows = flattenAssignmentTreeRows({
      folders: folders as any,
      slots,
      testCaseById,
      expandedFolders,
      expandedCases,
      descendantFolderIds: buildDescendantFolderIdMap(folders as any),
    });

    expect(rows.some((row) => row.type === 'folder' && row.folderName === 'Api')).toBe(true);
    expect(rows.some((row) => row.type === 'folder' && row.folderName === 'Auto Resize VN')).toBe(true);
    expect(rows.some((row) => row.type === 'case' && row.testCase.id === 11)).toBe(true);
    expect(rows.some((row) => row.type === 'slot' && row.slot.outlineIdx === 0)).toBe(true);
    expect(rows.some((row) => row.type === 'folder' && row.folderName === 'Auth')).toBe(false);
  });

  it('omits collapsed folder descendants', () => {
    const rows = flattenAssignmentTreeRows({
      folders: folders as any,
      slots,
      testCaseById,
      expandedFolders: new Set([3]),
      expandedCases: collectDefaultExpandedAssignmentCases(slots),
      descendantFolderIds: buildDescendantFolderIdMap(folders as any),
    });

    expect(rows.some((row) => row.type === 'case')).toBe(false);
    expect(rows.some((row) => row.type === 'folder' && row.folderName === 'Auto Resize VN')).toBe(false);
  });

  it('maps row types back to slot indices', () => {
    const expandedFolders = collectDefaultExpandedAssignmentFolders(folders as any, slots, testCaseById);
    const expandedCases = collectDefaultExpandedAssignmentCases(slots);
    const rows = flattenAssignmentTreeRows({
      folders: folders as any,
      slots,
      testCaseById,
      expandedFolders,
      expandedCases,
      descendantFolderIds: buildDescendantFolderIdMap(folders as any),
    });
    const folderRow = rows.find((row) => row.type === 'folder' && row.folderName === 'Auto Resize VN');
    expect(folderRow).toBeTruthy();
    expect(slotIndicesForAssignmentRow(folderRow!)).toEqual([0, 1, 2]);
  });
});
