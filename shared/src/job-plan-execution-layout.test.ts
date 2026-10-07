import { describe, expect, it } from 'vitest';
import {
  buildDefaultExecutionLayout,
  buildExecutionPlanSummaryFromLayout,
  buildLayoutSelectionSlots,
  compileLayoutRefsForJob,
  finalizeExecutionLayoutForSave,
  validateExecutionLayoutAgainstSelection,
  type ExecutionLayout,
} from './job-plan';

const outlineRowCountByCase = { 10: 2, 20: 0 };

const baseLayout = (): ExecutionLayout => ({
  planKey: 'regression-api',
  planEnv: [
    { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
    { key: 'NV_QA_TESTSAURUS_PLAN', value: '1' },
  ],
  jobs: [
    {
      name: 'Smoke',
      phase: 'P0',
      env: [
        { key: 'NV_SYSTEM_ID', value: 'id' },
        { key: 'NV_QA_TEST_DATA', value: 'smoke.yaml' },
      ],
      assignments: [{ testCaseId: 10, rowIndexes: [0] }, { testCaseId: 20 }],
    },
    {
      name: 'Follow-up',
      phase: 'P2',
      env: [
        { key: 'NV_SYSTEM_ID', value: 'id' },
        { key: 'NV_QA_TEST_DATA', value: 'follow.yaml' },
      ],
      assignments: [{ testCaseId: 10, rowIndexes: [1] }],
    },
  ],
});

describe('validateExecutionLayoutAgainstSelection', () => {
  it('accepts a layout that covers every selected slot exactly once', () => {
    const issues = validateExecutionLayoutAgainstSelection({
      layout: baseLayout(),
      testCaseIds: [10, 20],
      outlineSelections: [{ testCaseId: 10, rowIndexes: [0, 1] }],
      outlineRowCountByCase,
    });
    expect(issues).toEqual([]);
  });

  it('reports unassigned and duplicate assignment issues', () => {
    const layout = baseLayout();
    layout.jobs[0].assignments = [{ testCaseId: 10, rowIndexes: [0] }];
    layout.jobs[1].assignments = [{ testCaseId: 10, rowIndexes: [0] }];
    const issues = validateExecutionLayoutAgainstSelection({
      layout,
      testCaseIds: [10, 20],
      outlineSelections: [{ testCaseId: 10, rowIndexes: [0, 1] }],
      outlineRowCountByCase,
    });
    expect(issues.some((issue) => issue.kind === 'unassigned')).toBe(true);
    expect(issues.some((issue) => issue.kind === 'duplicate-assignment')).toBe(true);
  });

  it('rejects assignments outside the selected case set', () => {
    const issues = validateExecutionLayoutAgainstSelection({
      layout: {
        ...baseLayout(),
        jobs: [{
          name: 'Only',
          phase: 'P2',
          env: [
            { key: 'NV_SYSTEM_ID', value: 'id' },
            { key: 'NV_QA_TEST_DATA', value: 'all.yaml' },
          ],
          assignments: [{ testCaseId: 99 }],
        }],
      },
      testCaseIds: [10],
      outlineSelections: [],
      outlineRowCountByCase,
    });
    expect(issues.some((issue) => issue.kind === 'invalid-assignment')).toBe(true);
  });
});

describe('compileLayoutRefsForJob', () => {
  it('compiles outline refs from explicit assignments', () => {
    const executables = [
      { testCaseId: 10, tcRefId: 'POC-1#0', tagIds: [] },
      { testCaseId: 10, tcRefId: 'POC-1#1', tagIds: [] },
      { testCaseId: 20, tcRefId: 'POC-2', tagIds: [] },
    ];
    const outlineSources = [{ testCaseId: 10, rowCount: 2 }];
    expect(compileLayoutRefsForJob(
      [{ testCaseId: 10, rowIndexes: [0] }],
      executables,
      outlineSources,
    )).toBe('POC-1#0');
    expect(compileLayoutRefsForJob(
      [{ testCaseId: 10, rowIndexes: [0, 1] }],
      executables,
      outlineSources,
    )).toBe('POC-1');
  });
});

describe('buildExecutionPlanSummaryFromLayout', () => {
  it('orders phases and exposes assignment counts', () => {
    const summary = buildExecutionPlanSummaryFromLayout({
      layout: baseLayout(),
      branch: 'master',
      compiledRefsByJobName: { Smoke: 'POC-1#0,POC-2', 'Follow-up': 'POC-1#1' },
    });
    expect(summary?.phases.map((phase) => phase.phase)).toEqual(['P0', 'P2']);
    expect(summary?.phases[0].jobs[0].compiledCaseCount).toBe(2);
    expect(summary?.phases[1].jobs[0].assignedCaseCount).toBe(1);
  });
});

describe('buildLayoutSelectionSlots', () => {
  it('expands outline selections into discrete slots', () => {
    expect(buildLayoutSelectionSlots(
      [10, 20],
      [{ testCaseId: 10, rowIndexes: [1] }],
      outlineRowCountByCase,
    )).toEqual([
      { testCaseId: 10, outlineIdx: 1 },
      { testCaseId: 20, outlineIdx: null },
    ]);
  });
});

describe('finalizeExecutionLayoutForSave', () => {
  it('adds Testsaurus plan marker and required env templates', () => {
    const layout = finalizeExecutionLayoutForSave(
      buildDefaultExecutionLayout('5', 'api', 'run-plan'),
      '5',
      'api',
    );
    expect(layout.planEnv.some((entry) => entry.key === 'NV_QA_TESTSAURUS_PLAN' && entry.value === '1')).toBe(true);
    expect(layout.jobs[0].env.some((entry) => entry.key === 'NV_SYSTEM_ID')).toBe(true);
  });
});
