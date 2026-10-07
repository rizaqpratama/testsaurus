import { describe, expect, it } from 'vitest';
import type { LayoutSelectionSlot, TestCase } from '@/types';
import {
  formatAssignmentSlotDisplay,
  formatExecutionLayoutJobLabel,
  sortLayoutSlots,
} from './execution-layout-assignment';

const cases = new Map<number, TestCase>([
  { id: 10, refId: 'B-2', title: 'Beta' } as TestCase,
  { id: 20, refId: 'A-1', title: 'Alpha' } as TestCase,
].map((testCase) => [testCase.id, testCase]));

describe('formatAssignmentSlotDisplay', () => {
  it('shows outline row index and example values like the test run selector', () => {
    const testCase = {
      id: 10,
      refId: 'LP-1',
      title: 'VN resize scenario #1',
      content: [
        'Scenario Outline: seeded case 1 -',
        '  Given a user <Name>',
        'Examples:',
        '  | Name |',
        '  | Abadi |',
      ].join('\n'),
    } as TestCase;
    const outlineRowsByCaseId = new Map([[10, [
      {
        title: 'seeded case 1 -',
        steps: [],
        rowData: { Name: 'Abadi' },
        outlineIdx: 0,
      },
    ]]]);

    expect(formatAssignmentSlotDisplay(
      { testCaseId: 10, outlineIdx: 0 },
      testCase,
      outlineRowsByCaseId,
    )).toEqual({
      primary: 'LP-1#0',
      secondary: 'seeded case 1 -',
      detail: 'Name=Abadi',
    });
  });
});

describe('formatExecutionLayoutJobLabel', () => {
  it('includes phase and truncates long job names', () => {
    expect(formatExecutionLayoutJobLabel({ name: 'Smoke', phase: 'P2' }, 0)).toBe('Smoke · P2');
    expect(formatExecutionLayoutJobLabel({
      name: 'Job 1jassssasasdadadsdasadasdadadadad',
      phase: 'P2',
    }, 0)).toBe('Job 1jassssasasdadadsda… · P2');
  });
});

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
