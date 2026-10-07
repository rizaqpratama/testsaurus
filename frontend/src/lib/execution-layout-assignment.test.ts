import { describe, expect, it } from 'vitest';
import type { LayoutSelectionSlot, TestCase } from '@/types';
import { sortLayoutSlots } from './execution-layout-assignment';

const cases = new Map<number, TestCase>([
  { id: 10, refId: 'B-2', title: 'Beta' } as TestCase,
  { id: 20, refId: 'A-1', title: 'Alpha' } as TestCase,
].map((testCase) => [testCase.id, testCase]));

describe('sortLayoutSlots', () => {
  it('orders slots by test case title when requested', () => {
    const slots: LayoutSelectionSlot[] = [
      { testCaseId: 10, outlineIdx: null },
      { testCaseId: 20, outlineIdx: null },
    ];
    const sorted = sortLayoutSlots(slots, cases, { sortBy: 'title', sortDir: 'asc' });
    expect(sorted.map((slot) => slot.testCaseId)).toEqual([20, 10]);
  });
});
