import { describe, expect, it } from 'vitest';
import { applyRepairTriageGate, parseRepairTriage, permitsAutomationRepair, type AutomationRepairTriage } from '@testsaurus/shared';

const triage: AutomationRepairTriage = { baselineState: 'defect_present', cause: 'automation_defect', action: 'repair', repeatability: 'unknown', confidence: 'high',
  reasoning: 'The recorded DOM and selector disagree', evidence: ['TC-1, failed step 3, tests/page.py'], limitations: [] };

describe('repair triage policy', () => {
  it('accepts optional short summaries without changing the repair gate', () => {
    const enriched = { ...triage, headline: 'Heading mismatch', summary: 'The locator expects a different heading.', sourceReferences: [{ path: 'src/page.py', line: 8 }] };
    expect(parseRepairTriage(enriched)).toMatchObject(enriched);
    expect(permitsAutomationRepair(applyRepairTriageGate(enriched))).toBe(true);
    expect(() => parseRepairTriage({ ...enriched, summary: 'x'.repeat(241) })).toThrow();
    expect(parseRepairTriage({ ...enriched, sourceReferences: [
      { path: '../secret', line: 1 },
      { path: 'docs/repair-pr-smoke-test.md', line: 14 },
      { path: 'src/page.py', line: 8 },
    ] }).sourceReferences).toEqual([{ path: 'src/page.py', line: 8 }]);
    expect(parseRepairTriage(triage)).not.toHaveProperty('summary');
  });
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
