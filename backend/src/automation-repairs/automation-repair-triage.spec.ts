import { describe, expect, it } from 'vitest';
import { applyRepairTriageGate, parseRepairTriage, permitsAutomationRepair, type AutomationRepairTriage } from '@testsaurus/shared';

const triage: AutomationRepairTriage = { baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high',
  reasoning: 'The recorded DOM and selector disagree', evidence: ['TC-1, failed step 3, tests/page.py'], limitations: [] };

describe('repair triage policy', () => {
  it('authorizes only supported automation repairs', () => {
    expect(permitsAutomationRepair(applyRepairTriageGate(triage))).toBe(true);
    expect(permitsAutomationRepair(null)).toBe(false);
  });
  it.each(['low', 'medium'] as const)('requires more investigation at %s confidence', (confidence) => {
    const result = applyRepairTriageGate({ ...triage, confidence });
    expect(result.action).toBe('investigate');
    expect(permitsAutomationRepair(result)).toBe(false);
  });
  it('recommends retry instead of editing a suspected intermittent failure', () => {
    const result = applyRepairTriageGate({ ...triage, repeatability: 'suspected_intermittent' });
    expect(result.action).toBe('retry');
    expect(permitsAutomationRepair(result)).toBe(false);
  });
  it('cannot authorize a repair without cited evidence', () => {
    expect(applyRepairTriageGate({ ...triage, evidence: [] }).action).toBe('investigate');
  });
  it.each([null, {}, { ...triage, action: 'rerun_now' }, { ...triage, evidence: 'stacktrace' }, { ...triage, reasoning: ' ' }])('rejects malformed output', (value) => {
    expect(() => parseRepairTriage(value)).toThrow(/invalid/);
  });
});
