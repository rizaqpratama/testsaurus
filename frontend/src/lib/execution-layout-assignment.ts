import type { LayoutSelectionSlot, TestCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import { compareTestCases } from '@/lib/test-case-sort';

export function executionLayoutSlotKey(slot: LayoutSelectionSlot): string {
  return `${slot.testCaseId}:${slot.outlineIdx ?? 'scenario'}`;
}

export function sortLayoutSlots(
  slots: LayoutSelectionSlot[],
  testCaseById: Map<number, TestCase>,
  sort: TestCaseSort,
): LayoutSelectionSlot[] {
  const compare = compareTestCases(sort);
  return [...slots].sort((slotA, slotB) => {
    const caseA = testCaseById.get(slotA.testCaseId);
    const caseB = testCaseById.get(slotB.testCaseId);
    if (!caseA || !caseB) return 0;
    const byCase = compare(caseA, caseB);
    if (byCase !== 0) return byCase;
    const rowA = slotA.outlineIdx ?? -1;
    const rowB = slotB.outlineIdx ?? -1;
    return rowA - rowB;
  });
}
