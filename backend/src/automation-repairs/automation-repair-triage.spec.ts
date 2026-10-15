import { describe, expect, it } from 'vitest';
import { applyRepairTriageGate, parseRepairTriage, permitsAutomationRepair, REPAIR_TRIAGE_SCHEMA, type AutomationRepairTriage } from '@testsaurus/shared';

const triage: AutomationRepairTriage = { baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high',
  reasoning: 'The recorded DOM and selector disagree', evidence: ['TC-1, failed step 3, tests/page.py'], limitations: [] };

describe('repair triage policy', () => {
  it('advertises the same citation limit that the parser enforces', () => {
    const assessment = { itemId: 1, expectedBehavior: 'Dashboard displays a report', observedBehavior: 'Selector cannot find it',
      expectationCitations: Array.from({ length: 10 }, () => ({ sourceId: 'case:1', quote: 'Dashboard displays a report' })),
      whyAutomationIsWrong: 'Wrong selector', intentImpact: 'preserves', ...triage };
    expect(REPAIR_TRIAGE_SCHEMA.properties.cases.items.properties.expectationCitations.maxItems).toBe(10);
    expect(parseRepairTriage({ ...triage, protocolVersion: 2, cases: [assessment] }).cases).toHaveLength(1);
    expect(() => parseRepairTriage({ ...triage, protocolVersion: 2, cases: [{ ...assessment, expectationCitations: [...assessment.expectationCitations, ...assessment.expectationCitations.slice(0, 2)] }] })).toThrow(/at most 10 expectation citations/);
  });
  it('requires a verified expectation manifest before authorizing repairs', () => {
    expect(permitsAutomationRepair(applyRepairTriageGate(triage))).toBe(false);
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
