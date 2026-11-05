import type { TestCaseHealthEvidence } from '@testsaurus/shared';
import { describe, expect, it, vi } from 'vitest';
import { classifyHealth, parseHealthConfig, TestCaseHealthService } from './test-case-health.service';

const evidence = (...outcomes: Array<'passed' | 'failed' | 'error'>): TestCaseHealthEvidence[] => outcomes.map((outcome, index) => ({
  itemId: index + 1, runId: 7, runName: 'Build', executionId: index + 1,
  executionIndex: index + 1, finishedAt: new Date(2026, 0, index + 1).toISOString(), outcome, externalUrl: null,
}));

describe('Test Case Health', () => {
  it('classifies the approved unrounded pass-rate bands and short samples', () => {
    expect(classifyHealth(evidence())).toMatchObject({ state: 'unknown', sampleCount: 0 });
    expect(classifyHealth(evidence(...Array(9).fill('passed'), 'failed')).state).toBe('healthy');
    expect(classifyHealth(evidence(...Array(5).fill('passed'), ...Array(5).fill('error')))).toMatchObject({ state: 'flaky', sampleCount: 10, passedCount: 5 });
    expect(classifyHealth(evidence('failed', 'passed', 'passed'))).toMatchObject({ state: 'flaky', latestOutcome: 'failed' });
    expect(classifyHealth(evidence('passed', 'failed', 'failed'))).toMatchObject({ state: 'failing', latestOutcome: 'passed' });
    expect(classifyHealth(evidence('error'))).toMatchObject({ state: 'failing', passRate: 0 });
  });

  it('validates window and recency bounds', () => {
    expect(parseHealthConfig({})).toEqual({ historyWindowSize: 10, recencyDays: 30 });
    expect(() => parseHealthConfig({ historyWindowSize: 0 })).toThrow();
    expect(() => parseHealthConfig({ recencyDays: 366 })).toThrow();
    expect(() => parseHealthConfig({ tagId: 1 })).toThrow();
  });

  it('counts current outline rows separately and leaves missing evidence Unknown', async () => {
    const cases = [{ id: 1, refId: 'TC-1', title: 'Login', content: 'Scenario: Login\nGiven ready' }, {
      id: 2, refId: 'TC-2', title: 'Outline', content: 'Scenario Outline: Value <value>\nGiven <value>\nExamples:\n| value |\n| A |\n| B |',
    }];
    const query = vi.fn().mockResolvedValue([{ testCaseId: 1, tcRefId: 'TC-1', itemId: 3, runId: 4, runName: 'Smoke', executionId: 5, executionIndex: 2, finishedAt: new Date(), outcome: 'passed', externalUrl: null, excludedCount: '1' }]);
    const find = vi.fn().mockResolvedValue(cases);
    const db = { transaction: (_level: string, callback: any) => callback({ getRepository: () => ({ find }), query }) };
    const service = new TestCaseHealthService(db as any, { healthSources: find } as any, { current: () => ({}) } as any);
    const page = await service.page(10, parseHealthConfig({}), 'unknown', '', 1, 20);
    expect(page.summary.counts).toEqual({ healthy: 1, flaky: 0, failing: 0, unknown: 2 });
    expect(page.scenarios.map((scenario) => scenario.tcRefId)).toEqual(['TC-2#0', 'TC-2#1']);
    expect(query.mock.calls[0][0]).toContain('ROW_NUMBER() OVER');
    expect(query.mock.calls[0][0]).toContain('execution."finishedAt" >= $2');
    expect(query.mock.calls[0][1][3]).toBe(10);
  });
});
