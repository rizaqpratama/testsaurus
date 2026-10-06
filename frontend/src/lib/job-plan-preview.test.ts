import { describe, expect, it } from 'vitest';
import { buildDraftExecutionPlan, buildTagNameById } from './job-plan-preview';
import type { JobPlanDocument, TestCase } from '@/types';

const planDocument = (): JobPlanDocument => ({
  dialect: 'python',
  id: '5',
  name: 'TESTSAURUS-PLAN-POC',
  env: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }],
  branches: [{
    branchName: 'master',
    automationMode: 'api',
    jobs: [
      { name: 'Phase4 P0 API smoke', phase: 'P0', tagIds: [1], env: [] },
      { name: 'Phase4 P2 API follow-up', phase: 'P2', tagIds: [2], env: [] },
    ],
  }],
});

const testCase = (id: number, refId: string, tagIds: number[]): TestCase => ({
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
  tags: tagIds.map((tagId) => ({ id: tagId, name: tagId === 1 ? 'P0' : 'P2', projectId: 5, color: '#000' })),
  metadata: [],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
});

describe('buildDraftExecutionPlan', () => {
  it('includes compiled case counts for selected cases', () => {
    const summary = buildDraftExecutionPlan({
      document: planDocument(),
      planKey: 'TESTSAURUS-PLAN-POC',
      branch: 'master',
      testCases: [testCase(10, 'POC-1', [1]), testCase(20, 'POC-3', [2])],
      selectedTestCaseIds: [10, 20],
      tagNameById: buildTagNameById([
        { id: 1, name: 'P0' },
        { id: 2, name: 'P2' },
      ]),
    });

    const p0Job = summary?.phases.find((phase) => phase.phase === 'P0')?.jobs[0];
    const p2Job = summary?.phases.find((phase) => phase.phase === 'P2')?.jobs[0];
    expect(p0Job?.compiledCaseCount).toBe(1);
    expect(p2Job?.compiledCaseCount).toBe(1);
    expect(p0Job?.routingTagNames).toEqual(['P0']);
  });
});
