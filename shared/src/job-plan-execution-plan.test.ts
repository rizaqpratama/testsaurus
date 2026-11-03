import { describe, expect, it } from 'vitest';
import {
  applyCompiledRefsToDocument,
  buildExecutionPlanSummary,
  buildPlanRoutingIndex,
  caseMatchesRoutingGroups,
  compileJobPlanRefsForJob,
  normalizeJobRoutingGroups,
  planRoutesForCase,
  summarizePlanRoutingSelection,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  type JobPlanDocument,
} from './job-plan';

const tagNameById = { 1: 'smoke', 2: 'follow-up', 10: 'LM', 20: 'Part2' };

const baseDocument = (overrides: Partial<JobPlanDocument> = {}): JobPlanDocument => ({
  id: '5',
  name: 'TESTSAURUS-PLAN-POC',
  env: [{ key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' }],
  branches: [
    {
      branchName: 'master',
      automationMode: 'api',
      jobs: [
        {
          name: 'Phase4 P2 API follow-up',
          phase: 'P2',
          routingGroups: [[2]],
          env: [{ key: 'NV_QA_TEST_DATA', value: 'demo' }],
        },
        {
          name: 'Phase4 P0 API smoke',
          phase: 'P0',
          routingGroups: [[1]],
          env: [{ key: 'NV_QA_TEST_DATA', value: 'demo' }],
        },
      ],
    },
  ],
  ...overrides,
});

describe('normalizeJobRoutingGroups', () => {
  it('migrates legacy flat tagIds to OR groups', () => {
    expect(normalizeJobRoutingGroups({ tagIds: [1, 2] })).toEqual([[1], [2]]);
    expect(normalizeJobRoutingGroups({ tagIds: [1] })).toEqual([[1]]);
  });

  it('prefers explicit routingGroups over legacy tagIds', () => {
    expect(normalizeJobRoutingGroups({
      routingGroups: [[1, 2]],
      tagIds: [3],
    })).toEqual([[1, 2]]);
  });
});

describe('caseMatchesRoutingGroups', () => {
  it('requires all tags in an AND group', () => {
    expect(caseMatchesRoutingGroups([[10, 20]], [10])).toBe(false);
    expect(caseMatchesRoutingGroups([[10, 20]], [10, 20])).toBe(true);
  });

  it('matches when any OR group satisfies', () => {
    expect(caseMatchesRoutingGroups([[1], [2]], [2])).toBe(true);
    expect(caseMatchesRoutingGroups([[1], [2]], [3])).toBe(false);
  });
});

describe('buildExecutionPlanSummary', () => {
  it('preserves saved phase order for managed plans', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'master',
      tagNameById,
    });

    expect(summary).not.toBeNull();
    expect(summary!.phased).toBe(true);
    expect(summary!.phases.map((phase) => phase.phase)).toEqual(['P2', 'P0']);
    expect(summary!.phases[0].jobs[0].routingGroupLabels).toEqual(['follow-up']);
    expect(summary!.phases[1].jobs[0].routingGroupLabels).toEqual(['smoke']);
  });

  it('falls back to master branch jobs for an unknown ref', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'feature/foo',
      tagNameById,
    });

    expect(summary).not.toBeNull();
    expect(summary!.requestedBranch).toBe('feature/foo');
    expect(summary!.branchName).toBe('master');
  });

  it('marks legacy plans without the Testsaurus dispatch marker as not phased', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument({ env: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }] }),
      planKey: 'DEMO-QAX',
      branch: 'master',
      tagNameById,
    });

    expect(summary!.phased).toBe(false);
    expect(summary!.phases.map((phase) => phase.phase)).toEqual(['P0', 'P2']);
  });

  it('returns null when branch cannot be resolved', () => {
    const summary = buildExecutionPlanSummary({
      document: {
        id: '5',
        name: 'NO-MASTER',
        env: [],
        branches: [{
          branchName: 'develop',
          automationMode: 'api',
          jobs: [{ name: 'Job', phase: 'P2', routingGroups: [[1]], env: [] }],
        }],
      },
      planKey: 'NO-MASTER',
      branch: 'feature/foo',
      tagNameById,
    });

    expect(summary).toBeNull();
  });

  it('includes compiled case counts from dispatch refs', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'master',
      tagNameById,
      compiledRefsByJobName: {
        'Phase4 P0 API smoke': 'POC-1',
        'Phase4 P2 API follow-up': 'POC-3,POC-3#0',
      },
    });

    expect(summary!.phases[0].jobs[0].compiledCaseCount).toBe(2);
    expect(summary!.phases[1].jobs[0].compiledCaseCount).toBe(1);
  });
});

describe('buildPlanRoutingIndex', () => {
  it('requires all tags in an AND group before routing a case', () => {
    const summary = buildExecutionPlanSummary({
      document: {
        id: '5',
        name: 'POC',
        env: [],
        branches: [{
          branchName: 'master',
          automationMode: 'api',
          jobs: [
            {
              name: 'Combined job',
              phase: 'P0',
              routingGroups: [[1, 2]],
              env: [],
            },
          ],
        }],
      },
      planKey: 'POC',
      branch: 'master',
      tagNameById,
    });

    const index = buildPlanRoutingIndex(summary);
    expect(index?.previewable).toBe(true);
    if (!index || !index.previewable) throw new Error('expected previewable index');
    expect(planRoutesForCase(index, { tags: [{ id: 1 }] })).toEqual([]);
    expect(planRoutesForCase(index, { tags: [{ id: 1 }, { id: 2 }] })).toEqual([
      { phase: 'P0', name: 'Combined job' },
    ]);
  });

  it('marks jobs without tags as opaque', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument({
        branches: [{
          branchName: 'master',
          automationMode: 'api',
          jobs: [{ name: 'Legacy', phase: 'P2', routingGroups: [], env: [] }],
        }],
      }),
      planKey: 'DEMO-QAX',
      branch: 'master',
      tagNameById,
    });

    expect(buildPlanRoutingIndex(summary)).toEqual({ previewable: false });
  });

  it('passes through branch fallback fields from the summary', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'main',
      tagNameById,
    });
    const index = buildPlanRoutingIndex(summary);
    expect(index?.previewable).toBe(true);
    if (!index || !index.previewable) throw new Error('expected previewable index');
    expect(index.requestedBranch).toBe('main');
    expect(index.branchName).toBe('master');
  });

  it('returns null when no summary is provided', () => {
    expect(buildPlanRoutingIndex(null)).toBeNull();
  });
});

describe('summarizePlanRoutingSelection', () => {
  it('counts selected cases that intersect the routing index', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'master',
      tagNameById,
    });
    const index = buildPlanRoutingIndex(summary);
    expect(summarizePlanRoutingSelection(index, [
      { tags: [{ id: 1 }] },
      { tags: [{ id: 99 }] },
      { tags: [] },
    ])).toEqual({ selected: 3, willRun: 1, notRouted: 2 });
  });
});

describe('planRoutesForCase', () => {
  it('returns jobs whose routing groups match the case', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'master',
      tagNameById,
    });
    const index = buildPlanRoutingIndex(summary);
    expect(planRoutesForCase(index, { tags: [{ id: 1 }] })).toEqual([
      { phase: 'P0', name: 'Phase4 P0 API smoke' },
    ]);
  });
});

describe('compileJobPlanRefsForJob', () => {
  it('keeps outline row ids when every row is selected', () => {
    const executables = [
      { testCaseId: 10, tcRefId: 'POC-1', tagIds: [1] },
      { testCaseId: 20, tcRefId: 'POC-3#0', tagIds: [2] },
      { testCaseId: 30, tcRefId: 'POC-9', tagIds: [] },
    ];
    const outlineSources = [{ testCaseId: 20, rowCount: 2 }];

    expect(compileJobPlanRefsForJob([[1]], executables, outlineSources)).toBe('POC-1');
    expect(compileJobPlanRefsForJob([[2]], executables, outlineSources)).toBe('POC-3#0');
    expect(compileJobPlanRefsForJob([[2]], [
      { testCaseId: 20, tcRefId: 'POC-3#0', tagIds: [2] },
      { testCaseId: 20, tcRefId: 'POC-3#1', tagIds: [2] },
    ], outlineSources)).toBe('POC-3#0,POC-3#1');
    expect(compileJobPlanRefsForJob([[2]], [
      { testCaseId: 21, tcRefId: 'LM-321#0', tagIds: [2] },
    ], [{ testCaseId: 21, rowCount: 1 }])).toBe('LM-321#0');
  });

  it('requires all tags in an AND group before compiling refs', () => {
    const executables = [
      { testCaseId: 10, tcRefId: 'POC-1', tagIds: [10] },
      { testCaseId: 11, tcRefId: 'POC-2', tagIds: [10, 20] },
    ];

    expect(compileJobPlanRefsForJob([[10, 20]], executables, [])).toBe('POC-2');
    expect(compileJobPlanRefsForJob([[10, 20]], executables, [])).not.toContain('POC-1');
  });
});

describe('applyCompiledRefsToDocument', () => {
  it('writes NV_QA_TESTSAURUS_REFS onto matching branch jobs', () => {
    const compiled = applyCompiledRefsToDocument(baseDocument(), 'master', {
      'Phase4 P0 API smoke': 'POC-1',
    });
    const job = compiled.branches[0].jobs.find((entry) => entry.name === 'Phase4 P0 API smoke');
    expect(job?.env).toContainEqual({ key: 'NV_QA_TESTSAURUS_REFS', value: 'POC-1' });
  });
});
