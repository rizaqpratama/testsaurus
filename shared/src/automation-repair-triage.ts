import type { AutomationRepairTriage } from './automation-repair-types';

export const REPAIR_TRIAGE_CAUSES = ['automation_defect', 'api_or_application', 'environment', 'test_data', 'unknown'] as const;
export const REPAIR_TRIAGE_REPEATABILITY = ['suspected_intermittent', 'consistent_failure', 'unknown'] as const;
export const REPAIR_TRIAGE_ACTIONS = ['retry', 'repair', 'investigate', 'insufficient_evidence', 'already_fixed'] as const;
export const REPAIR_BASELINE_STATES = ['defect_present', 'already_fixed', 'unknown'] as const;
export const REPAIR_TRIAGE_CONFIDENCE = ['low', 'medium', 'high'] as const;
const REPAIR_CASE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    itemId: { type: 'integer', minimum: 1 }, expectedBehavior: { type: 'string', maxLength: 12000 }, observedBehavior: { type: 'string', maxLength: 12000 },
    expectationCitations: { type: 'array', maxItems: 10, items: { type: 'object', additionalProperties: false, properties: { sourceId: { type: 'string', maxLength: 200 }, quote: { type: 'string', maxLength: 4000 } }, required: ['sourceId', 'quote'] } },
    whyAutomationIsWrong: { type: 'string', maxLength: 12000 }, intentImpact: { type: 'string', enum: ['preserves', 'changes', 'unknown'] },
    cause: { type: 'string', enum: REPAIR_TRIAGE_CAUSES }, action: { type: 'string', enum: REPAIR_TRIAGE_ACTIONS },
    baselineState: { type: 'string', enum: REPAIR_BASELINE_STATES }, confidence: { type: 'string', enum: REPAIR_TRIAGE_CONFIDENCE },
    repeatability: { type: 'string', enum: REPAIR_TRIAGE_REPEATABILITY },
    evidence: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 2000 } }, limitations: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 2000 } },
  }, required: ['itemId', 'expectedBehavior', 'observedBehavior', 'expectationCitations', 'whyAutomationIsWrong', 'intentImpact', 'cause', 'action', 'baselineState', 'confidence', 'repeatability', 'evidence', 'limitations'],
};

export const REPAIR_TRIAGE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    protocolVersion: { type: 'integer', enum: [2] },
    cases: { type: 'array', minItems: 1, maxItems: 20, items: REPAIR_CASE_SCHEMA },
    baselineState: { type: 'string', enum: REPAIR_BASELINE_STATES },
    cause: { type: 'string', enum: REPAIR_TRIAGE_CAUSES },
    repeatability: { type: 'string', enum: REPAIR_TRIAGE_REPEATABILITY },
    action: { type: 'string', enum: REPAIR_TRIAGE_ACTIONS },
    confidence: { type: 'string', enum: REPAIR_TRIAGE_CONFIDENCE },
    reasoning: { type: 'string', minLength: 1, maxLength: 12000 },
    evidence: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 2000 } },
    limitations: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 2000 } },
  }, required: ['protocolVersion', 'cases', 'baselineState', 'cause', 'repeatability', 'action', 'confidence', 'reasoning', 'evidence', 'limitations'],
};

export function parseRepairTriage(value: unknown): AutomationRepairTriage {
  const triage = value as AutomationRepairTriage;
  if (!triage || typeof triage !== 'object'
    || (triage.baselineState !== undefined && !REPAIR_BASELINE_STATES.includes(triage.baselineState))
    || !REPAIR_TRIAGE_CAUSES.includes(triage.cause)
    || !REPAIR_TRIAGE_REPEATABILITY.includes(triage.repeatability)
    || !REPAIR_TRIAGE_ACTIONS.includes(triage.action)
    || !REPAIR_TRIAGE_CONFIDENCE.includes(triage.confidence)
    || typeof triage.reasoning !== 'string' || !triage.reasoning.trim() || triage.reasoning.length > 12000
    || !['evidence', 'limitations'].every((key) => {
      const items = triage[key as 'evidence' | 'limitations'];
      return Array.isArray(items) && items.length <= 30 && items.every((item) => typeof item === 'string' && item.length <= 2000);
    })) throw new Error('The triage report is invalid');
  if (triage.cases) validateCases(triage.cases);
  return { protocolVersion: triage.protocolVersion, cases: triage.cases, baselineState: triage.baselineState ?? 'unknown', cause: triage.cause, repeatability: triage.repeatability, action: triage.action,
    confidence: triage.confidence, reasoning: triage.reasoning, evidence: [...triage.evidence], limitations: [...triage.limitations] };
}

export function permitsAutomationRepair(triage: AutomationRepairTriage | null | undefined): boolean {
  return Boolean(triage && triage.protocolVersion === 2 && triage.evidenceValidated === true && triage.cases?.length && triage.baselineState === 'defect_present' && triage.action === 'repair' && triage.cause === 'automation_defect'
    && triage.confidence === 'high' && triage.repeatability !== 'suspected_intermittent'
    && typeof triage.reasoning === 'string' && triage.reasoning.trim()
    && Array.isArray(triage.evidence) && triage.evidence.some((item) => typeof item === 'string' && item.trim()));
}

/** The backend owns the edit gate; a model recommendation alone cannot open it. */
export function applyRepairTriageGate(value: unknown): AutomationRepairTriage {
  const triage = parseRepairTriage(value);
  if (triage.baselineState === 'already_fixed' || triage.action === 'already_fixed') {
    triage.action = triage.baselineState === 'already_fixed' && triage.confidence === 'high' && triage.evidence.some((item) => item.trim()) ? 'already_fixed' : 'investigate';
  }
  if (triage.action === 'repair' && !permitsAutomationRepair(triage)) {
    triage.action = triage.repeatability === 'suspected_intermittent' ? 'retry' : 'investigate';
    triage.limitations = [...triage.limitations, 'Code edits require a high-confidence automation defect supported by evidence, without a suspected intermittent failure, and confirmation that the defect remains in the selected baseline.'].slice(-30);
  }
  return triage;
}

function validateCases(cases: NonNullable<AutomationRepairTriage['cases']>) {
  if (!Array.isArray(cases) || cases.length < 1 || cases.length > 20) throw new Error('Invalid case assessments');
  for (const c of cases) {
    if (Array.isArray(c?.expectationCitations) && c.expectationCitations.length > 10) throw new Error('Invalid case assessment: at most 10 expectation citations are allowed per case');
    if (!Number.isSafeInteger(c.itemId) || c.itemId <= 0 || !['preserves', 'changes', 'unknown'].includes(c.intentImpact)
      || !REPAIR_TRIAGE_CAUSES.includes(c.cause) || !REPAIR_TRIAGE_ACTIONS.includes(c.action) || !REPAIR_BASELINE_STATES.includes(c.baselineState)
      || !REPAIR_TRIAGE_CONFIDENCE.includes(c.confidence) || !REPAIR_TRIAGE_REPEATABILITY.includes(c.repeatability)
      || !['expectedBehavior', 'observedBehavior', 'whyAutomationIsWrong'].every(k => typeof c[k as 'expectedBehavior'] === 'string' && c[k as 'expectedBehavior'].length <= 12000)
      || !['evidence', 'limitations'].every(k => Array.isArray(c[k as 'evidence']) && c[k as 'evidence'].length <= 30 && c[k as 'evidence'].every(v => typeof v === 'string' && v.length <= 2000))
      || !Array.isArray(c.expectationCitations) || c.expectationCitations.length > 10 || c.expectationCitations.some(v => typeof v.sourceId !== 'string' || v.sourceId.length > 200 || typeof v.quote !== 'string' || v.quote.length > 4000)) throw new Error('Invalid case assessment');
  }
}
