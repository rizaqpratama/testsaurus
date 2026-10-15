import { describe, expect, it } from 'vitest';
import {
  permitsAutomationRepair,
  parseRepairTriage,
  validateRepairAssessments,
  type RepairCaseAssessment,
  type RepairDecisionContext,
  type AutomationRepairTriage,
} from '@testsaurus/shared';
const assessment: RepairCaseAssessment = {
  itemId: 1,
  expectedBehavior: 'The dashboard must load',
  observedBehavior: 'A locator is missing',
  expectationCitations: [
    { sourceId: 'case:1', quote: 'The dashboard must load' },
  ],
  whyAutomationIsWrong:
    'The navigation anchor changed without changing the intended dashboard assertion',
  intentImpact: 'preserves',
  cause: 'automation_defect',
  action: 'repair',
  repeatability: 'unknown',
  baselineState: 'defect_present',
  confidence: 'high',
  evidence: ['Required dashboard is visible in the recorded screenshot'],
  limitations: [],
};
const manifest: RepairDecisionContext = {
  protocolVersion: 2,
  context: null,
  comparisons: [],
  limitations: [],
  sources: [
    {
      id: 'case:1',
      kind: 'case',
      itemIds: [1],
      title: 'Dashboard',
      content: 'The dashboard must load',
      contentHash: 'fixture',
      recordedAt: '2026-10-14',
    },
  ],
};
const triage: AutomationRepairTriage = {
  protocolVersion: 2,
  cases: [assessment],
  cause: 'automation_defect',
  action: 'repair',
  repeatability: 'unknown',
  baselineState: 'defect_present',
  confidence: 'high',
  reasoning:
    'The required behavior is present but the automation anchor is wrong',
  evidence: ['Screenshot and expectation'],
  limitations: [],
};
const gate = (cases: RepairCaseAssessment[], context = manifest) =>
  validateRepairAssessments(
    { ...triage, cases },
    cases.map((c) => c.itemId),
    context,
  );
describe('Evidence-based repair gate', () => {
  it('authorizes a supported implementation change preserving intent', () =>
    expect(permitsAutomationRepair(gate([assessment]))).toBe(true));
  it('cannot authorize legacy or model-invented validation flags', () =>
    expect(
      permitsAutomationRepair(
        parseRepairTriage({ ...triage, evidenceValidated: true }),
      ),
    ).toBe(false));
  it.each([
    'api_or_application',
    'environment',
    'test_data',
    'unknown',
  ] as const)(
    'holds a %s diagnosis even with a confident batch summary',
    (cause) =>
      expect(
        permitsAutomationRepair(
          gate([{ ...assessment, cause, action: 'investigate' }]),
        ),
      ).toBe(false),
  );
  it.each(['changes', 'unknown'] as const)(
    'holds intent impact %s',
    (intentImpact) =>
      expect(
        permitsAutomationRepair(gate([{ ...assessment, intentImpact }])),
      ).toBe(false),
  );
  it('holds suspected flakes without starting a retry', () =>
    expect(
      gate([
        {
          ...assessment,
          repeatability: 'suspected_intermittent',
          action: 'retry',
        },
      ]).action,
    ).toBe('retry'));
  it('holds a mixed batch and preserves the individual recommendation', () => {
    const result = gate([
      assessment,
      {
        ...assessment,
        itemId: 2,
        expectationCitations: [],
        cause: 'api_or_application',
        action: 'investigate',
      },
    ]);
    expect(result.action).toBe('investigate');
    expect(result.cases?.[0].action).toBe('repair');
  });
  it('blocks unsupported or missing expectations', () =>
    expect(
      permitsAutomationRepair(
        gate([{ ...assessment, expectationCitations: [] }]),
      ),
    ).toBe(false));
  it.each([
    { sourceId: 'invented', quote: 'The dashboard must load' },
    { sourceId: 'case:1', quote: 'Invented requirement' },
  ])('rejects a fabricated citation', (citation) =>
    expect(() =>
      gate([{ ...assessment, expectationCitations: [citation] }]),
    ).toThrow(/citation/),
  );
  it('rejects another case’s expectation', () =>
    expect(() => gate([{ ...assessment, itemId: 2 }])).toThrow(/citation/));
  it('rejects duplicate or omitted case coverage', () =>
    expect(() =>
      validateRepairAssessments(
        { ...triage, cases: [assessment, assessment] },
        [1, 2],
        manifest,
      ),
    ).toThrow(/exactly once/));
  it('blocks changed document references', () =>
    expect(
      permitsAutomationRepair(
        gate([assessment], { ...manifest, limitations: ['Document changed'] }),
      ),
    ).toBe(false));
  it('stops for already-fixed source with cited expectation evidence', () =>
    expect(
      validateRepairAssessments(
        {
          ...triage,
          action: 'already_fixed',
          baselineState: 'already_fixed',
          cases: [
            {
              ...assessment,
              action: 'already_fixed',
              baselineState: 'already_fixed',
            },
          ],
        },
        [1],
        manifest,
      ).action,
    ).toBe('already_fixed'));
  it('does not accept history alone as an expectation', () =>
    expect(() =>
      gate([
        {
          ...assessment,
          expectationCitations: [{ sourceId: 'history:9', quote: 'passed' }],
        },
      ]),
    ).toThrow(/citation/));
});
