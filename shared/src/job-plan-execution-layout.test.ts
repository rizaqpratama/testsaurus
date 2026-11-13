import { describe, expect, it } from 'vitest';
import {
  assignLayoutSlotsToJob,
  buildDefaultExecutionLayout,
  buildExecutionPlanSummaryFromLayout,
  buildLayoutSelectionSlots,
  compileLayoutRefsForJob,
  finalizeExecutionLayoutForSave,
  executionLayoutToJobPlanDocument,
  normalizeExecutionLayout,
  findLayoutSlotJobIndex,
  groupLayoutValidationIssues,
  removeLayoutSlotsFromJob,
  summarizeLayoutAssignments,
  unassignLayoutSlots,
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

  it('rejects empty phases and empty jobs with explicit validation issues', () => {
    const layout = normalizeExecutionLayout(baseLayout());
    const emptyPhase = { id: 'phase-empty', name: 'Empty phase' };
    layout.phases!.push(emptyPhase);
    layout.jobs.push({
      id: 'job-empty',
      name: 'Empty job',
      phaseId: layout.phases![0].id,
      phase: layout.phases![0].name,
      env: [],
      assignments: [],
    });
    const issues = validateExecutionLayoutAgainstSelection({
      layout,
      testCaseIds: [10, 20],
      outlineSelections: [{ testCaseId: 10, rowIndexes: [0, 1] }],
      outlineRowCountByCase,
    });
    expect(issues.some((issue) => issue.kind === 'empty-phase' && issue.message.includes('Empty phase'))).toBe(true);
    expect(issues.some((issue) => issue.kind === 'empty-job' && issue.jobName === 'Empty job')).toBe(true);
  });
});

describe('compileLayoutRefsForJob', () => {
  it('keeps assigned refs and displayed counts consistent when removing legacy priority', () => {
    const layout = normalizeExecutionLayout(baseLayout());
    layout.planEnv.push({ key: 'NV_QA_PRIORITY', value: 'P0' });
    const saved = finalizeExecutionLayoutForSave(layout, '5', 'api');
    expect(saved.planEnv.some((entry) => entry.key === 'NV_QA_PRIORITY')).toBe(false);
    expect(saved.jobs.map((job) => job.assignments)).toEqual(layout.jobs.map((job) => job.assignments));
    const executables = [
      { testCaseId: 10, tcRefId: 'POC-1#0', tagIds: [] },
      { testCaseId: 10, tcRefId: 'POC-1#1', tagIds: [] },
      { testCaseId: 20, tcRefId: 'POC-2', tagIds: [] },
    ];
    const refs = Object.fromEntries(saved.jobs.map((job) => [job.name, compileLayoutRefsForJob(job.assignments, executables, [])]));
    expect(refs).toEqual({ Smoke: 'POC-1#0,POC-2', 'Follow-up': 'POC-1#1' });
    expect(buildExecutionPlanSummaryFromLayout({ layout: saved, branch: 'master', compiledRefsByJobName: refs }))
      .toEqual(buildExecutionPlanSummaryFromLayout({ layout, branch: 'master', compiledRefsByJobName: refs }));
    expect(validateExecutionLayoutAgainstSelection({
      layout: saved, testCaseIds: [10, 20],
      outlineSelections: [{ testCaseId: 10, rowIndexes: [0, 1] }], outlineRowCountByCase,
    })).toEqual([]);
  });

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
    )).toBe('POC-1#0,POC-1#1');
    expect(compileLayoutRefsForJob(
      [{ testCaseId: 30 }],
      [{ testCaseId: 30, tcRefId: 'LM-321#0', tagIds: [] }],
      [{ testCaseId: 30, rowCount: 1 }],
    )).toBe('LM-321#0');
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

  it('preserves configured phase and job order through summaries and dispatch documents', () => {
    const layout: ExecutionLayout = {
      planKey: 'ordered-plan',
      planEnv: [{ key: 'NV_QA_TESTSAURUS_PLAN', value: '1' }],
      phases: [
        { id: 'phase-regression', name: 'Regression' },
        { id: 'phase-smoke', name: 'Smoke' },
      ],
      jobs: [
        { id: 'job-smoke-2', name: 'Smoke 2', phaseId: 'phase-smoke', phase: 'Smoke', env: [], assignments: [] },
        { id: 'job-regression', name: 'Regression 1', phaseId: 'phase-regression', phase: 'Regression', env: [], assignments: [] },
        { id: 'job-smoke-1', name: 'Smoke 1', phaseId: 'phase-smoke', phase: 'Smoke', env: [], assignments: [] },
      ],
    };
    const summary = buildExecutionPlanSummaryFromLayout({ layout, branch: 'master' });
    expect(summary?.phases.map((phase) => phase.phase)).toEqual(['Regression', 'Smoke']);
    expect(summary?.phases[1].jobs.map((job) => job.name)).toEqual(['Smoke 2', 'Smoke 1']);

    const document = executionLayoutToJobPlanDocument(layout, '5', 'master');
    expect(document.branches[0].jobs.map((job) => job.name)).toEqual(['Regression 1', 'Smoke 2', 'Smoke 1']);
    expect(document.branches[0].jobs.map((job) => job.phase)).toEqual(['Regression', 'Smoke', 'Smoke']);
  });

  it('normalizes legacy job phase labels into an ordered editable phase list', () => {
    const normalized = normalizeExecutionLayout(baseLayout());
    expect(normalized.phases?.map((phase) => phase.name)).toEqual(['P0', 'P2']);
    expect(normalized.jobs.every((job) => Boolean(job.phaseId && job.id))).toBe(true);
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

describe('summarizeLayoutAssignments', () => {
  it('counts assigned and unassigned executable slots', () => {
    const layout = baseLayout();
    layout.jobs[1].assignments = [];
    const summary = summarizeLayoutAssignments({
      layout,
      testCaseIds: [10, 20],
      outlineSelections: [{ testCaseId: 10, rowIndexes: [0, 1] }],
      outlineRowCountByCase,
    });
    expect(summary.selectedSlotCount).toBe(3);
    expect(summary.assignedSlotCount).toBe(2);
    expect(summary.unassignedSlotCount).toBe(1);
    expect(summary.assignedByJob[0].count).toBe(2);
  });
});

describe('assignLayoutSlotsToJob', () => {
  it('assigns unassigned slots to the target job and hides them from other jobs', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    layout.jobs.push({
      name: 'Job 2',
      phase: 'P2',
      env: layout.jobs[0].env,
      assignments: [],
    });
    const slots = buildLayoutSelectionSlots([20], [], { 20: 0 });
    const next = assignLayoutSlotsToJob(layout, 1, slots, { 20: 0 }, []);
    expect(findLayoutSlotJobIndex(next, slots[0], { 20: 0 }, [])).toBe(1);
  });

  it('removes slots from a job', () => {
    const layout = baseLayout();
    const slot = { testCaseId: 20, outlineIdx: null };
    const next = removeLayoutSlotsFromJob(layout, 0, [slot], outlineRowCountByCase, []);
    expect(findLayoutSlotJobIndex(next, slot, outlineRowCountByCase, [])).toBeNull();
  });
});

describe('unassignLayoutSlots', () => {
  it('removes each slot from whichever job holds it', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    layout.jobs[0].assignments = [{ testCaseId: 20 }];
    layout.jobs.push({ name: 'Job 2', phase: 'P2', env: layout.jobs[0].env, assignments: [{ testCaseId: 21 }] });
    const slots = [{ testCaseId: 20, outlineIdx: null }, { testCaseId: 21, outlineIdx: null }];

    const next = unassignLayoutSlots(layout, slots, {}, []);

    expect(next.jobs[0].assignments).toEqual([]);
    expect(next.jobs[1].assignments).toEqual([]);
    expect(layout.jobs[0].assignments).toEqual([{ testCaseId: 20 }]);
  });

  it('removes a single outline row and keeps the others', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    layout.jobs[0].assignments = [{ testCaseId: 10 }];

    const next = unassignLayoutSlots(layout, [{ testCaseId: 10, outlineIdx: 0 }], { 10: 2 }, []);

    expect(next.jobs[0].assignments).toEqual([{ testCaseId: 10, rowIndexes: [1] }]);
  });

  it('returns the layout untouched for no slots', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    expect(unassignLayoutSlots(layout, [], {}, [])).toBe(layout);
  });
});

describe('groupLayoutValidationIssues', () => {
  it('aggregates unassigned issues for large selections', () => {
    const issues = Array.from({ length: 5 }, (_, index) => ({
      kind: 'unassigned' as const,
      message: `Test case #${index} is selected but not assigned to any job.`,
      testCaseId: index,
    }));
    const grouped = groupLayoutValidationIssues(issues, { maxExamples: 2 });
    expect(grouped).toHaveLength(1);
    expect(grouped[0].message).toContain('5 executable scenarios');
    expect(grouped[0].examples).toBeUndefined();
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

  it('omits empty NV_QA_MOBILE_APP_URL for mobile mode', () => {
    const layout = finalizeExecutionLayoutForSave(
      buildDefaultExecutionLayout('5', 'mobile', 'run-plan'),
      '5',
      'mobile',
    );
    expect(layout.planEnv.find((entry) => entry.key === 'NV_QA_MOBILE_APP_URL')).toBeUndefined();
  });
});


it('rejects duplicate saved job IDs so deep links identify exactly one job', () => {
  const layout = baseLayout();
  layout.jobs.forEach((job) => { job.id = 'same-job'; });
  const issues = validateExecutionLayoutAgainstSelection({ layout, testCaseIds: [10, 20], outlineSelections: [], outlineRowCountByCase });
  expect(issues).toContainEqual(expect.objectContaining({ kind: 'duplicate-job-id' }));
});

it('materializes missing job IDs on save and preserves them after rename and reorder', () => {
  const saved = finalizeExecutionLayoutForSave(baseLayout(), '7', 'api');
  const id = saved.jobs[0].id;
  expect(id).toBeTruthy();
  saved.jobs[0].name = 'Renamed'; saved.jobs.reverse();
  const next = finalizeExecutionLayoutForSave(saved, '7', 'api');
  expect(next.jobs.find((job) => job.id === id)?.name).toBe('Renamed');
});
