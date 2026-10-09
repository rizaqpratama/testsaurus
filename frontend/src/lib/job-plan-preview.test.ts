import { describe, expect, it } from 'vitest';
import { buildDraftExecutionPlanFromLayout } from './job-plan-preview';
import type { ExecutionLayout, TestCase } from '@/types';

const layout = (): ExecutionLayout => ({
  planKey: 'TESTSAURUS-PLAN-POC',
  planEnv: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }],
  jobs: [
    {
      name: 'P0 smoke',
      phase: 'P0',
      env: [],
      assignments: [{ testCaseId: 10 }],
    },
    {
      name: 'P2 follow-up',
      phase: 'P2',
      env: [],
      assignments: [{ testCaseId: 20 }],
    },
  ],
});

const testCase = (id: number, refId: string): TestCase => ({
  id,
  refId,
  title: refId,
  content: 'Scenario: demo',
  folderId: 1,
  projectId: 5,
  status: 'active',
  priority: 'medium',
  automationTestCoverage: 'manual',
  isEmbedded: false,
  sequence: id,
  tags: [],
  metadata: [],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
});

describe('buildDraftExecutionPlanFromLayout', () => {
  it('includes assignment and compiled case counts for selected cases', () => {
    const summary = buildDraftExecutionPlanFromLayout({
      layout: layout(),
      branch: 'master',
      testCases: [testCase(10, 'POC-1'), testCase(20, 'POC-3')],
      selectedTestCaseIds: [10, 20],
    });

    const p0Job = summary?.phases.find((phase) => phase.phase === 'P0')?.jobs[0];
    const p2Job = summary?.phases.find((phase) => phase.phase === 'P2')?.jobs[0];
    expect(p0Job?.assignedCaseCount).toBe(1);
    expect(p2Job?.assignedCaseCount).toBe(1);
    expect(p0Job?.compiledCaseCount).toBe(1);
    expect(p2Job?.compiledCaseCount).toBe(1);
  });

  it('supports outline row assignments when compiling refs', () => {
    const summary = buildDraftExecutionPlanFromLayout({
      layout: {
        ...layout(),
        jobs: [{
          name: 'Outline job',
          phase: 'P0',
          env: [],
          assignments: [{ testCaseId: 30, rowIndexes: [1] }],
        }],
      },
      branch: 'master',
      testCases: [{
        ...testCase(30, 'POC-16'),
        content: `Scenario Outline: Login as <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |\n    | viewer |`,
      }],
      selectedTestCaseIds: [30],
      outlineSelections: { 30: [0, 1] },
    });

    const job = summary?.phases[0]?.jobs[0];
    expect(job?.assignedCaseCount).toBe(1);
    expect(job?.compiledCaseCount).toBe(1);
  });
});
