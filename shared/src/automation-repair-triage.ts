import type { AutomationRepairTriage } from './automation-repair-types';

export const REPAIR_TRIAGE_CAUSES = ['automation_defect', 'api_or_application', 'environment', 'test_data', 'unknown'] as const;
export const REPAIR_TRIAGE_REPEATABILITY = ['suspected_intermittent', 'consistent_failure', 'unknown'] as const;
export const REPAIR_TRIAGE_ACTIONS = ['retry', 'repair', 'investigate', 'insufficient_evidence', 'already_fixed'] as const;
export const REPAIR_BASELINE_STATES = ['defect_present', 'already_fixed', 'unknown'] as const;
export const REPAIR_TRIAGE_CONFIDENCE = ['low', 'medium', 'high'] as const;
export const REPAIR_TRIAGE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    headline: { type: 'string', minLength: 1, maxLength: 100 },
    summary: { type: 'string', minLength: 1, maxLength: 240 },
    sourceReferences: { type: 'array', maxItems: 10, items: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', maxLength: 250 }, line: { type: 'integer', minimum: 1 } }, required: ['path', 'line'] } },
    baselineState: { type: 'string', enum: REPAIR_BASELINE_STATES },
    cause: { type: 'string', enum: REPAIR_TRIAGE_CAUSES },
    repeatability: { type: 'string', enum: REPAIR_TRIAGE_REPEATABILITY },
    action: { type: 'string', enum: REPAIR_TRIAGE_ACTIONS },
    confidence: { type: 'string', enum: REPAIR_TRIAGE_CONFIDENCE },
    reasoning: { type: 'string', minLength: 1, maxLength: 12000 },
    evidence: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 2000 } },
    limitations: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 2000 } },
  }, required: ['headline', 'summary', 'sourceReferences', 'baselineState', 'cause', 'repeatability', 'action', 'confidence', 'reasoning', 'evidence', 'limitations'],
};

export function parseRepairTriage(value: unknown): AutomationRepairTriage {
  const triage = value as AutomationRepairTriage;
  if (!triage || typeof triage !== 'object'
    || (triage.baselineState !== undefined && !REPAIR_BASELINE_STATES.includes(triage.baselineState))
    || !REPAIR_TRIAGE_CAUSES.includes(triage.cause)
    || !REPAIR_TRIAGE_REPEATABILITY.includes(triage.repeatability)
    || !REPAIR_TRIAGE_ACTIONS.includes(triage.action)
    || !REPAIR_TRIAGE_CONFIDENCE.includes(triage.confidence)
    || (triage.headline !== undefined && (typeof triage.headline !== 'string' || !triage.headline.trim() || triage.headline.length > 100))
    || (triage.summary !== undefined && (typeof triage.summary !== 'string' || !triage.summary.trim() || triage.summary.length > 240))
    || (triage.sourceReferences !== undefined && (!Array.isArray(triage.sourceReferences) || triage.sourceReferences.length > 10))
    || typeof triage.reasoning !== 'string' || !triage.reasoning.trim() || triage.reasoning.length > 12000
    || !['evidence', 'limitations'].every((key) => {
      const items = triage[key as 'evidence' | 'limitations'];
      return Array.isArray(items) && items.length <= 30 && items.every((item) => typeof item === 'string' && item.length <= 2000);
    })) throw new Error('The triage report is invalid');
  return { ...(triage.headline ? { headline: triage.headline.trim() } : {}), ...(triage.summary ? { summary: triage.summary.trim() } : {}), ...(triage.sourceReferences ? { sourceReferences: triage.sourceReferences.filter(validRepairSourceReference).map(({ path, line }) => ({ path, line })) } : {}), baselineState: triage.baselineState ?? 'unknown', cause: triage.cause, repeatability: triage.repeatability, action: triage.action,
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

export function validRepairSourceReference(value: unknown): value is { path: string; line: number } {
  const ref = value as { path: string; line: number };
  return Boolean(ref && typeof ref.path === 'string' && /^(src|tests)\/[A-Za-z0-9_./-]{1,245}$/.test(ref.path)
    && !ref.path.split('/').some((part) => !part || part.startsWith('.') || /^(secrets|credentials)$/.test(part))
    && Number.isSafeInteger(ref.line) && ref.line > 0 && ref.line <= 1000000);
}
