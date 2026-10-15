import type { AutomationRepairTriage } from './automation-repair-types';

export interface RepairExpectationSource {
  id: string;
  kind: 'case' | 'document' | 'clarification';
  itemIds: number[];
  title: string;
  content: string;
  contentHash: string;
  recordedAt: string;
  documentId?: number;
  sourceUrl?: string | null;
  truncated?: boolean;
}
export interface RepairContext {
  repository?: string | null;
  label: string;
  applicability: string;
  revision: string;
  savedBy: number;
  savedAt: string;
  sources: RepairExpectationSource[];
}
export interface RepairHistoryComparison {
  itemId: number;
  lastPassingExecutionId: number | null;
  lastPassingExecutionIndex?: number;
  comparable: boolean;
  differences: string[];
  missing: string[];
  lastPassingCommit: string | null;
}
export interface RepairCaseAssessment {
  itemId: number;
  expectedBehavior: string;
  observedBehavior: string;
  expectationCitations: Array<{ sourceId: string; quote: string }>;
  whyAutomationIsWrong: string;
  intentImpact: 'preserves' | 'changes' | 'unknown';
  cause: AutomationRepairTriage['cause'];
  action: AutomationRepairTriage['action'];
  repeatability: AutomationRepairTriage['repeatability'];
  baselineState: NonNullable<AutomationRepairTriage['baselineState']>;
  confidence: AutomationRepairTriage['confidence'];
  evidence: string[];
  limitations: string[];
}
export interface RepairDecisionContext {
  protocolVersion: 2;
  context: RepairContext | null;
  sources: RepairExpectationSource[];
  comparisons: RepairHistoryComparison[];
  limitations: string[];
}
export type RepairReviewVerdict =
  | 'accept'
  | 'request_changes'
  | 'product_defect'
  | 'need_evidence';
export interface RepairReview {
  id: number;
  jobId: number;
  attemptNumber: number;
  patchDigest: string;
  publicationCommit: string | null;
  userId: number;
  verdict: RepairReviewVerdict;
  explanation: string;
  itemIds: number[];
  validation: 'not_run' | 'passed' | 'failed';
  validationNote: string;
  createdAt: string | Date;
}
export interface RepairRevision {
  reviewId: number;
  previousAttemptNumber: number;
  previousPatch: string;
  expectedHead: string | null;
  feedback: string;
}

export function supportsCaseRepair(c: RepairCaseAssessment): boolean {
  return (
    c.expectationCitations.length > 0 &&
    Boolean(c.expectedBehavior.trim()) &&
    Boolean(c.observedBehavior.trim()) &&
    c.baselineState === 'defect_present' &&
    c.cause === 'automation_defect' &&
    c.action === 'repair' &&
    c.confidence === 'high' &&
    c.intentImpact === 'preserves' &&
    Boolean(c.whyAutomationIsWrong.trim()) &&
    c.repeatability !== 'suspected_intermittent' &&
    c.evidence.some((e) => e.trim())
  );
}

/** Source provenance is checked in code; semantic correctness still requires QA judgment. */
export function validateRepairAssessments(
  triage: AutomationRepairTriage,
  itemIds: number[],
  manifest: RepairDecisionContext,
): AutomationRepairTriage {
  const result = { ...triage, evidenceValidated: false };
  const cases = triage.cases ?? [];
  if (
    triage.protocolVersion !== 2 ||
    cases.length !== itemIds.length ||
    new Set(cases.map((c) => c.itemId)).size !== cases.length ||
    cases.some((c) => !itemIds.includes(c.itemId))
  )
    throw new Error('Triage must assess every selected case exactly once');
  for (const assessment of cases) {
    for (const citation of assessment.expectationCitations) {
      const source = manifest.sources.find(
        (s) =>
          s.id === citation.sourceId && s.itemIds.includes(assessment.itemId),
      );
      if (
        !source ||
        !citation.quote.trim() ||
        !source.content.includes(citation.quote)
      )
        throw new Error(
          'Expectation citation does not match a frozen source for this case',
        );
    }
  }
  const supported = (c: RepairCaseAssessment) =>
    c.expectationCitations.length > 0 && Boolean(c.expectedBehavior.trim());
  const repairs = cases.every(supportsCaseRepair);
  const alreadyFixed = cases.every(
    (c) =>
      supported(c) &&
      c.baselineState === 'already_fixed' &&
      c.action === 'already_fixed' &&
      c.confidence === 'high' &&
      c.evidence.some((e) => e.trim()),
  );
  result.evidenceValidated = manifest.limitations.length === 0;
  if (
    repairs &&
    result.evidenceValidated &&
    triage.action === 'repair' &&
    triage.cause === 'automation_defect' &&
    triage.confidence === 'high' &&
    triage.baselineState === 'defect_present' &&
    triage.repeatability !== 'suspected_intermittent'
  ) {
    result.action = 'repair';
    result.cause = 'automation_defect';
    result.confidence = 'high';
    result.baselineState = 'defect_present';
    result.repeatability = cases.every(
      (c) => c.repeatability === 'consistent_failure',
    )
      ? 'consistent_failure'
      : 'unknown';
  } else if (
    alreadyFixed &&
    result.evidenceValidated &&
    triage.action === 'already_fixed' &&
    triage.baselineState === 'already_fixed' &&
    triage.confidence === 'high'
  ) {
    result.action = 'already_fixed';
    result.baselineState = 'already_fixed';
  } else {
    result.action = cases.every((c) => c.action === 'retry')
      ? 'retry'
      : cases.every((c) => c.action === 'insufficient_evidence')
        ? 'insufficient_evidence'
        : 'investigate';
    result.limitations = [
      ...result.limitations,
      ...manifest.limitations,
      'This batch requires QA review; every case must independently support a repair that preserves expectations.',
    ].slice(-30);
  }
  return result;
}

/** Conservative structural screen, not a proof of semantic preservation. */
export function repairPatchIntentConcerns(patch: string): string[] {
  const concerns: string[] = [];
  for (const line of patch.split('\n')) {
    if (/^-(?!-).*\b(?:assert\b|expect\s*\()/.test(line))
      concerns.push(
        'An existing assertion or expectation was changed; QA must handle this manually.',
      );
    if (
      /^\+(?!\+).*(?:\b(?:pytest\.)?(?:skip|xfail)\s*\(|@pytest\.mark\.(?:skip|xfail)|\b(?:test|it|describe)\.(?:skip|only)\s*\()/.test(
        line,
      )
    )
      concerns.push('The patch skips or narrows test execution.');
  }
  return [...new Set(concerns)];
}
