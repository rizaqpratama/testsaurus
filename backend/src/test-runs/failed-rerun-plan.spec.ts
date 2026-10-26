import { describe, expect, it } from 'vitest';
import { filterFailedRerunPlan } from './failed-rerun-plan';
import type { JobPlanDocument } from '@testsaurus/shared';

const plan = (): JobPlanDocument => ({
  id: '2', env: [{ key: 'NV_QA_TESTSAURUS_PLAN', value: '1' }], branches: [{ branchName: 'main', jobs: [
    { name: 'Passed', phase: 'Setup', env: [{ key: 'NV_QA_TESTSAURUS_REFS', value: 'TC-1' }] },
    { name: 'Mixed', phase: 'Regression', env: [{ key: 'NV_SYSTEM_ID', value: 'cs' }, { key: 'NV_QA_TESTSAURUS_REFS', value: 'TC-2' }] },
    { name: 'Last', phase: 'P0', env: [{ key: 'NV_QA_TESTSAURUS_REFS', value: 'TC-3#2' }] },
  ] }],
});

describe('failed-only frozen plan', () => {
  it('keeps exact failed rows in their original jobs and phase order without mutating the baseline', () => {
    const baseline = plan();
    const original = structuredClone(baseline);
    const filtered = filterFailedRerunPlan(baseline, 'main', ['TC-1', 'TC-2#0', 'TC-2#1', 'TC-3#2'], ['TC-2#1', 'TC-3#2']);
    expect(filtered.branches[0].jobs.map((job) => job.name)).toEqual(['Mixed', 'Last']);
    expect(filtered.branches[0].jobs[0].env).toEqual([
      { key: 'NV_SYSTEM_ID', value: 'cs' }, { key: 'NV_QA_TESTSAURUS_REFS', value: 'TC-2#1' },
    ]);
    expect(JSON.parse(filtered.env.find((entry) => entry.key === 'NV_QA_TESTSAURUS_PHASE_ORDER')!.value)).toEqual(['Regression', 'P0']);
    expect(baseline).toEqual(original);
  });
  it('refuses ambiguous or absent ownership instead of broadening selection', () => {
    const baseline = plan();
    baseline.branches[0].jobs.push({ ...baseline.branches[0].jobs[1], name: 'Duplicate' });
    expect(() => filterFailedRerunPlan(baseline, 'main', ['TC-2#1'], ['TC-2#1'])).toThrow('exactly one');
    expect(() => filterFailedRerunPlan(plan(), 'main', ['TC-9'], ['TC-9'])).toThrow('exactly one');
    expect(() => filterFailedRerunPlan(plan(), 'main', ['TC-1'], [])).toThrow('exactly one');
  });
});
