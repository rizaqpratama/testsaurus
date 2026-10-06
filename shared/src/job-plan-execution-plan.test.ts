import { describe, expect, it } from 'vitest';
import {
  applyCompiledRefsToDocument,
  buildExecutionPlanSummary,
  buildPlanRoutingIndex,
  compileJobPlanRefsForJob,
  planRoutesForCase,
  summarizePlanRoutingSelection,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  type JobPlanDocument,
} from './job-plan';

const tagNameById = { 1: 'smoke', 2: 'follow-up' };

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
          tagIds: [2],
          env: [{ key: 'NV_QA_TEST_DATA', value: 'demo' }],
        },
        {
          name: 'Phase4 P0 API smoke',
          phase: 'P0',
          tagIds: [1],
          env: [{ key: 'NV_QA_TEST_DATA', value: 'demo' }],
        },
      ],
    },
  ],
  ...overrides,
});

describe('buildExecutionPlanSummary', () => {
  it('orders phases P0 before P2 regardless of branch job list order', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'master',
      tagNameById,
    });

    expect(summary).not.toBeNull();
    expect(summary!.phased).toBe(true);
    expect(summary!.phases.map((phase) => phase.phase)).toEqual(['P0', 'P2']);
    expect(summary!.phases[0].jobs[0].routingTagNames).toEqual(['smoke']);
    expect(summary!.phases[1].jobs[0].routingTagNames).toEqual(['follow-up']);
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
          jobs: [{ name: 'Job', phase: 'P2', tagIds: [1], env: [] }],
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

    expect(summary!.phases[0].jobs[0].compiledCaseCount).toBe(1);
    expect(summary!.phases[1].jobs[0].compiledCaseCount).toBe(2);
  });
});

describe('buildPlanRoutingIndex', () => {
  it('indexes jobs by routing tag ids', () => {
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
              tagIds: [1, 2],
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
    expect(index.routesByTagId[1]).toEqual([{ phase: 'P0', name: 'Combined job' }]);
    expect(index.routesByTagId[2]).toEqual([{ phase: 'P0', name: 'Combined job' }]);
  });

  it('marks jobs without tags as opaque', () => {
    const summary = buildExecutionPlanSummary({
      document: baseDocument({
        branches: [{
          branchName: 'master',
          automationMode: 'api',
          jobs: [{ name: 'Legacy', phase: 'P2', tagIds: [], env: [] }],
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
  it('returns all jobs that share a tag with the case', () => {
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
  it('keeps partial outline refs and collapses a full outline', () => {
    const executables = [
      { testCaseId: 10, tcRefId: 'POC-1', tagIds: [1] },
      { testCaseId: 20, tcRefId: 'POC-3#0', tagIds: [2] },
      { testCaseId: 30, tcRefId: 'POC-9', tagIds: [] },
    ];
    const outlineSources = [{ testCaseId: 20, rowCount: 2 }];

    expect(compileJobPlanRefsForJob([1], executables, outlineSources)).toBe('POC-1');
    expect(compileJobPlanRefsForJob([2], executables, outlineSources)).toBe('POC-3#0');
    expect(compileJobPlanRefsForJob([2], [
      { testCaseId: 20, tcRefId: 'POC-3#0', tagIds: [2] },
      { testCaseId: 20, tcRefId: 'POC-3#1', tagIds: [2] },
    ], outlineSources)).toBe('POC-3');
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
