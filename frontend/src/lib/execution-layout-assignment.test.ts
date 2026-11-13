import { describe, expect, it } from 'vitest';
import type { ExecutionLayout, LayoutSelectionSlot, TestCase } from '@/types';
import {
  formatAssignmentSlotDisplay,
  formatExecutionLayoutJobLabel,
  pickDefaultTargetJobId,
  sortLayoutSlots,
  summarizeLayoutDraftChanges,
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

const twoJobs = (first: ExecutionLayout['jobs'][number]['assignments'], second: ExecutionLayout['jobs'][number]['assignments']): ExecutionLayout => ({
  planKey: 'plan',
  planEnv: [],
  jobs: [
    { id: 'job-a', name: 'Job 1', phase: 'P2', env: [], assignments: first },
    { id: 'job-b', name: 'Job 2', phase: 'P2', env: [], assignments: second },
  ],
});

describe('summarizeLayoutDraftChanges', () => {
  const slots: LayoutSelectionSlot[] = [1, 2, 3, 4, 5].map((testCaseId) => ({ testCaseId, outlineIdx: null }));

  it('counts moved, newly assigned and unassigned slots', () => {
    const before = twoJobs([{ testCaseId: 1 }, { testCaseId: 2 }, { testCaseId: 3 }, { testCaseId: 4 }], []);
    const after = twoJobs([{ testCaseId: 4 }], [{ testCaseId: 1 }, { testCaseId: 2 }, { testCaseId: 3 }, { testCaseId: 5 }]);

    const summary = summarizeLayoutDraftChanges(before, after, slots, {}, []);

    expect(summary.moved).toEqual([{ from: 'Job 1', to: 'Job 2', count: 3 }]);
    expect(summary.assigned).toEqual([{ to: 'Job 2', count: 1 }]);
    expect(summary.unassigned).toBe(0);
    expect(summary.text).toBe('3 moved Job 1 → Job 2 · 1 assigned to Job 2');
  });

  it('reports unassigned slots and stays empty without changes', () => {
    const before = twoJobs([{ testCaseId: 1 }, { testCaseId: 2 }], []);

    expect(summarizeLayoutDraftChanges(before, twoJobs([{ testCaseId: 1 }], []), slots, {}, []).text).toBe('1 unassigned');
    expect(summarizeLayoutDraftChanges(before, before, slots, {}, []).text).toBe('');
  });
});

describe('pickDefaultTargetJobId', () => {
  const layout = twoJobs([{ testCaseId: 1 }], [{ testCaseId: 2 }, { testCaseId: 3 }]);

  it('picks the job holding the most configured cases from the selected folders', () => {
    expect(pickDefaultTargetJobId(layout, { 1: 10, 2: 20, 3: 20 }, [20, 20])).toBe('job-b');
    expect(pickDefaultTargetJobId(layout, { 1: 10, 2: 20, 3: 20 }, [10])).toBe('job-a');
  });

  it('falls back to the first job when no folder matches', () => {
    expect(pickDefaultTargetJobId(layout, { 1: 10, 2: 20, 3: 20 }, [99])).toBe('job-a');
    expect(pickDefaultTargetJobId(layout, {}, [])).toBe('job-a');
  });
});
