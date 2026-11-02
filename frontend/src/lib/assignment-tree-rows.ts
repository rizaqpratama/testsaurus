import type { Folder, LayoutSelectionSlot, TestCase } from '@/types';
import { executionLayoutSlotKey } from '@/lib/execution-layout-assignment';
import {
  buildFolderTree,
  collectExpandableFolderIds,
  folderBranchHasVisibleCases,
} from '@/lib/test-case-tree-rows';

export const ASSIGNMENT_TREE_ROW_HEIGHT = 72;
export const ASSIGNMENT_TREE_CASE_META_ROW_HEIGHT = 104;
export const ASSIGNMENT_TREE_FOLDER_ROW_HEIGHT = 40;

export type AssignmentTreeRow =
  | {
    type: 'folder';
    key: string;
    folderId: number;
    folderName: string;
    depth: number;
    slotIndices: number[];
  }
  | {
    type: 'case';
    key: string;
    testCase: TestCase;
    depth: number;
    slotIndices: number[];
    outlineExpanded: boolean;
    showOutlineChildren: boolean;
  }
  | {
    type: 'slot';
    key: string;
    slot: LayoutSelectionSlot;
    slotIndex: number;
    testCase: TestCase;
    depth: number;
  };

export function collectSlotsByCaseId(slots: LayoutSelectionSlot[]): Map<number, number[]> {
  const map = new Map<number, number[]>();
  slots.forEach((slot, index) => {
    const existing = map.get(slot.testCaseId) ?? [];
    existing.push(index);
    map.set(slot.testCaseId, existing);
  });
  return map;
}

export function collectFolderIdsWithSlots(
  slots: LayoutSelectionSlot[],
  testCaseById: Map<number, TestCase>,
): Set<number> {
  const ids = new Set<number>();
  slots.forEach((slot) => {
    const folderId = testCaseById.get(slot.testCaseId)?.folderId;
    if (folderId != null) ids.add(folderId);
  });
  return ids;
}

export function caseShowsOutlineChildren(slotIndices: number[], slots: LayoutSelectionSlot[]): boolean {
  if (slotIndices.length > 1) return true;
  if (slotIndices.length === 1) return slots[slotIndices[0]]?.outlineIdx != null;
  return false;
}

export function collectExpandableAssignmentCaseIds(
  slotsByCaseId: Map<number, number[]>,
  slots: LayoutSelectionSlot[],
): number[] {
  const ids: number[] = [];
  slotsByCaseId.forEach((slotIndices, testCaseId) => {
    if (caseShowsOutlineChildren(slotIndices, slots)) ids.push(testCaseId);
  });
  return ids;
}

export function slotIndicesForAssignmentRow(row: AssignmentTreeRow): number[] {
  if (row.type === 'slot') return [row.slotIndex];
  return row.slotIndices;
}

interface FlattenAssignmentTreeRowsInput {
  folders: Folder[];
  slots: LayoutSelectionSlot[];
  testCaseById: Map<number, TestCase>;
  expandedFolders: Set<number>;
  expandedCases: Set<number>;
  descendantFolderIds: Map<number, Set<number>>;
}

export function flattenAssignmentTreeRows({
  folders,
  slots,
  testCaseById,
  expandedFolders,
  expandedCases,
  descendantFolderIds,
}: FlattenAssignmentTreeRowsInput): AssignmentTreeRow[] {
  const tree = buildFolderTree(folders);
  const slotsByCaseId = collectSlotsByCaseId(slots);
  const folderIdsWithSlots = collectFolderIdsWithSlots(slots, testCaseById);
  const rows: AssignmentTreeRow[] = [];

  const caseOrder = [...slotsByCaseId.keys()];

  const visitCasesInFolder = (folderId: number, depth: number) => {
    const casesInFolder = caseOrder.filter((testCaseId) => {
      const testCase = testCaseById.get(testCaseId);
      return testCase?.folderId === folderId;
    });

    casesInFolder.forEach((testCaseId) => {
      const testCase = testCaseById.get(testCaseId);
      if (!testCase) return;
      const slotIndices = slotsByCaseId.get(testCaseId) ?? [];
      if (!slotIndices.length) return;

      const showOutlineChildren = caseShowsOutlineChildren(slotIndices, slots);
      const outlineExpanded = expandedCases.has(testCaseId);

      rows.push({
        type: 'case',
        key: `case:${testCaseId}`,
        testCase,
        depth,
        slotIndices,
        outlineExpanded,
        showOutlineChildren,
      });

      if (showOutlineChildren && outlineExpanded) {
        slotIndices.forEach((slotIndex) => {
          const slot = slots[slotIndex];
          rows.push({
            type: 'slot',
            key: `slot:${executionLayoutSlotKey(slot)}`,
            slot,
            slotIndex,
            testCase,
            depth,
          });
        });
      }
    });
  };

  const visitFolder = (folder: Folder & { children?: Folder[] }, depth: number) => {
    if (!folderBranchHasVisibleCases(folder, folderIdsWithSlots)) return;

    const subtreeFolderIds = descendantFolderIds.get(folder.id) ?? new Set([folder.id]);
    const slotIndices = slots
      .map((slot, index) => ({ slot, index }))
      .filter(({ slot }) => {
        const folderId = testCaseById.get(slot.testCaseId)?.folderId;
        return folderId != null && subtreeFolderIds.has(folderId);
      })
      .map(({ index }) => index);

    rows.push({
      type: 'folder',
      key: `folder:${folder.id}`,
      folderId: folder.id,
      folderName: folder.name,
      depth,
      slotIndices,
    });

    if (!expandedFolders.has(folder.id)) return;

    visitCasesInFolder(folder.id, depth + 1);
    (folder.children ?? []).forEach((child) => {
      visitFolder(child as Folder & { children?: Folder[] }, depth + 1);
    });
  };

  tree.forEach((folder) => visitFolder(folder, 0));
  return rows;
}

export function collectDefaultExpandedAssignmentFolders(
  folders: Folder[],
  slots: LayoutSelectionSlot[],
  testCaseById: Map<number, TestCase>,
): Set<number> {
  const tree = buildFolderTree(folders);
  const folderIdsWithSlots = collectFolderIdsWithSlots(slots, testCaseById);
  return new Set(collectExpandableFolderIds(tree, folderIdsWithSlots));
}

export function collectDefaultExpandedAssignmentCases(
  slots: LayoutSelectionSlot[],
): Set<number> {
  const slotsByCaseId = collectSlotsByCaseId(slots);
  return new Set(collectExpandableAssignmentCaseIds(slotsByCaseId, slots));
}
