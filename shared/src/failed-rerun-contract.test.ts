import { describe, expect, it } from 'vitest';
import { applyAutomationModeToPlanEnv, buildExecutionPlanSummary, JOB_PLAN_TESTSAURUS_ATTEMPTS_KEY } from './job-plan';

describe('failed-rerun configuration contract', () => {
  it.each(['api', 'web', 'mobile'] as const)('automatically enables attempts for %s builds, including previously disabled settings', (mode) => {
    for (const env of [[], [{ key: JOB_PLAN_TESTSAURUS_ATTEMPTS_KEY, value: '0' }]]) {
      expect(applyAutomationModeToPlanEnv(env, mode)).toContainEqual({ key: JOB_PLAN_TESTSAURUS_ATTEMPTS_KEY, value: '1' });
    }
  });
  it('preserves saved phase order in build summaries and omits empty phases', () => {
    const summary = buildExecutionPlanSummary({
      planKey: 'fixture', branch: 'main', phased: true,
      document: { id: '2', env: [{ key: 'NV_QA_TESTSAURUS_PHASE_ORDER', value: '["Regression","Empty","P0"]' }], branches: [{ branchName: 'main', jobs: [
        { name: 'First', phase: 'Regression', env: [] }, { name: 'Last', phase: 'P0', env: [] },
      ] }] },
    });
    expect(summary?.explicitPhaseOrder).toBe(true);
    expect(summary?.phases.map((phase) => phase.phase)).toEqual(['Regression', 'P0']);
  });
});
