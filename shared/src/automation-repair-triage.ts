import type { AutomationRepairTriage } from './automation-repair-types';

export const REPAIR_TRIAGE_CAUSES = ['automation_defect', 'api_or_application', 'environment', 'test_data', 'unknown'] as const;
export const REPAIR_TRIAGE_REPEATABILITY = ['suspected_intermittent', 'consistent_failure', 'unknown'] as const;
export const REPAIR_TRIAGE_ACTIONS = ['retry', 'repair', 'investigate', 'insufficient_evidence', 'already_fixed'] as const;
export const REPAIR_BASELINE_STATES = ['defect_present', 'already_fixed', 'unknown'] as const;
export const REPAIR_TRIAGE_CONFIDENCE = ['low', 'medium', 'high'] as const;
export const REPAIR_TRIAGE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    baselineState: { type: 'string', enum: REPAIR_BASELINE_STATES },
    cause: { type: 'string', enum: REPAIR_TRIAGE_CAUSES },
    repeatability: { type: 'string', enum: REPAIR_TRIAGE_REPEATABILITY },
    action: { type: 'string', enum: REPAIR_TRIAGE_ACTIONS },
    confidence: { type: 'string', enum: REPAIR_TRIAGE_CONFIDENCE },
    reasoning: { type: 'string' },
    evidence: { type: 'array', items: { type: 'string' } },
    limitations: { type: 'array', items: { type: 'string' } },
  }, required: ['baselineState', 'cause', 'repeatability', 'action', 'confidence', 'reasoning', 'evidence', 'limitations'],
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
  return { baselineState: triage.baselineState ?? 'unknown', cause: triage.cause, repeatability: triage.repeatability, action: triage.action,
    confidence: triage.confidence, reasoning: triage.reasoning, evidence: [...triage.evidence], limitations: [...triage.limitations] };
}

export function permitsAutomationRepair(triage: AutomationRepairTriage | null | undefined): boolean {
  return Boolean(triage && triage.baselineState === 'defect_present' && triage.action === 'repair' && triage.cause === 'automation_defect'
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
