import { describe, expect, it } from 'vitest';
import { buildDefaultExecutionLayout } from '@/types';
import {
  buildOutlineRowCountByCase,
  buildOutlineSelectionList,
  validateLayoutAgainstCaseSelection,
} from './execution-layout-selection';

describe('execution-layout-selection', () => {
  it('builds outline helpers from selected cases', () => {
    const testCases = [{
      id: 10,
      refId: 'POC-1',
      content: 'Scenario Outline: Login\n  Examples:\n    | u |\n    | a |',
    }] as any;

    expect(buildOutlineRowCountByCase(testCases, [10])).toEqual({ 10: 1 });
    expect(buildOutlineSelectionList({ 10: [0] })).toEqual([{ testCaseId: 10, rowIndexes: [0] }]);
  });

  it('validates layout assignments for the selected scope', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    layout.jobs[0].assignments = [{ testCaseId: 10 }];
    layout.jobs[0].env = [
      { key: 'NV_SYSTEM_ID', value: 'id' },
      { key: 'NV_QA_TEST_DATA', value: 'data.yaml' },
    ];

    const issues = validateLayoutAgainstCaseSelection({
      layout,
      testCases: [{ id: 10, refId: 'POC-1', content: 'Scenario: Login' }] as any,
      selectedTestCaseIds: [10],
      outlineSelections: {},
    });

    expect(issues).toEqual([]);
  });
});
