import { describe, expect, it } from 'vitest';
import {
  buildDisplayEntries,
  buildOutlineRowRef,
  executableItems,
  isOutlineParentItem,
  orderedExecutableItems,
  outlineParentRef,
} from '@/lib/test-run-items';
import type { TestRunItem } from '@/types';

const outlineContent = [
  'Scenario Outline: feed pets',
  'Given I feed <food>',
  'Examples:',
  '| food |',
  '| apple |',
  '| banana |',
].join('\n');

function outlineParent(id: number): TestRunItem {
  return {
    id,
    testRunId: 1,
    parentOutlineId: null,
    outlineIdx: null,
    tcRefId: null,
    testCaseId: 50,
    executionStatus: 'not_executed',
    assignedTo: null,
    notes: null,
    stepStatuses: null,
    jiraTicketId: null,
    jiraCommentId: null,
    jiraPostedAt: null,
    snapshotTitle: 'feed pets',
    snapshotSteps: { rawContent: outlineContent },
    testCase: { id: 50, refId: 'FEED-1', title: 'feed pets', content: outlineContent } as TestRunItem['testCase'],
    artifacts: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('test-run-items', () => {
  it('groups parents with ordered children', () => {
    const parent = outlineParent(20);
    const children = [
      { ...outlineParent(21), id: 22, parentOutlineId: 20, outlineIdx: 1, tcRefId: 'FEED-1#1', snapshotTitle: 'feed banana' },
      { ...outlineParent(21), id: 21, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'FEED-1#0', snapshotTitle: 'feed apple' },
    ];
    const entries = buildDisplayEntries([parent, ...children]);
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('outline');
    if (entries[0].kind === 'outline') {
      expect(entries[0].children.map((child) => child.outlineIdx)).toEqual([0, 1]);
    }
  });

  it('excludes outline parents from executable items', () => {
    const parent = outlineParent(20);
    const child = { ...outlineParent(21), id: 21, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'FEED-1#0' };
    expect(isOutlineParentItem(parent)).toBe(true);
    expect(executableItems([parent, child])).toEqual([child]);
  });

  it('orders executable items as plain rows then outline children', () => {
    const parent = outlineParent(20);
    const child = { ...outlineParent(21), id: 21, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'FEED-1#0' };
    const plain = {
      ...outlineParent(30),
      id: 30,
      snapshotTitle: 'plain',
      snapshotSteps: { rawContent: 'Scenario: plain\nGiven plain' },
      testCase: { id: 60, refId: 'PLAIN-1', title: 'plain', content: 'Scenario: plain\nGiven plain' } as TestRunItem['testCase'],
    };
    expect(orderedExecutableItems([plain, parent, child]).map((item) => item.id)).toEqual([30, 21]);
  });

  it('builds row refs from sibling tcRefId before live test case ref', () => {
    const parent = outlineParent(20);
    const siblings = [
      { ...outlineParent(21), id: 21, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'SNAP-9#0' },
    ];
    expect(buildOutlineRowRef(parent, 2, siblings)).toBe('SNAP-9#2');
    expect(buildOutlineRowRef(parent, 0, [])).toBe('FEED-1#0');
  });

  it('builds parent refs from sibling tcRefId before live test case ref', () => {
    const parent = outlineParent(20);
    const siblings = [
      { ...outlineParent(21), id: 21, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'SNAP-9#0' },
    ];
    expect(outlineParentRef(parent, siblings)).toBe('SNAP-9');
    expect(outlineParentRef(parent, [])).toBe('FEED-1');
  });
});
