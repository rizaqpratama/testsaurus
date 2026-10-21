import type { AutomationRepairFailureSnapshot } from '@testsaurus/shared';

export const REPAIR_EVIDENCE_LIMITS = { metadataPerCase: 100, attachments: 20, images: 6, attachmentBytes: 2_000_000, totalBytes: 8_000_000 } as const;
export const EVIDENCE_TEXT_TYPES = new Set(['text/plain', 'text/csv', 'application/json', 'application/xml', 'text/xml']);
export const EVIDENCE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export interface RepairEvidenceArtifact {
  id: number;
  testRunItemId: number;
  originalName: string;
  mimeType: string;
  size: number;
  stepIndex?: number | null;
  stepKey?: string | null;
}
type Failure = Pick<AutomationRepairFailureSnapshot, 'itemId' | 'stepStatuses'>;

/** Ordering is evidence selection, not proof that an unlinked image depicts a failure. */
export function rankRepairEvidenceForCase<T extends RepairEvidenceArtifact>(failure: Failure, records: T[]): T[] {
  const steps = Array.isArray(failure.stepStatuses) ? failure.stepStatuses.filter((step) =>
    step && typeof step === 'object' && ['failed', 'error', 'broken'].includes(step.status)) : [];
  const keys = new Set(steps.map((step) => step.stepKey).filter((key) => typeof key === 'string'));
  const indexes = new Set(steps.map((step) => step.index).filter(Number.isSafeInteger));
  const failedStep = (artifact: T) => artifact.stepKey != null
    ? keys.has(artifact.stepKey) : artifact.stepIndex != null && indexes.has(artifact.stepIndex);
  const score = (artifact: T) => {
    if (EVIDENCE_IMAGE_TYPES.has(artifact.mimeType)) {
      if (failedStep(artifact)) return 0;
      // Some Allure report screenshots have no reliable step identity. Prefer
      // recent ones over login/setup images, without inventing a step mapping.
      return artifact.stepKey == null && artifact.stepIndex == null ? 1 : 2;
    }
    if (failedStep(artifact)) return 3;
    if (/browser-console|browser-network|\blog\b/i.test(artifact.originalName)) return 4;
    return 5;
  };
  return records.filter((record) => record.testRunItemId === failure.itemId)
    .sort((a, b) => score(a) - score(b) || b.id - a.id);
}

/** Share the fixed loading budget across cases instead of oldest global IDs. */
export function selectRepairEvidenceAttachments<T extends RepairEvidenceArtifact>(failures: Failure[], groups: T[][]): T[] {
  const ranked = failures.map((failure, index) => rankRepairEvidenceForCase(failure, groups[index] ?? [])
    .filter((record) => Number.isSafeInteger(record.size) && record.size >= 0 && record.size <= REPAIR_EVIDENCE_LIMITS.attachmentBytes));
  const roundRobin = (lists: T[][], limit: number) => {
    const selected: T[] = [];
    for (let index = 0; selected.length < limit && lists.some((list) => index < list.length); index++)
      for (const list of lists) {
        if (selected.length >= limit) break;
        if (list[index]) selected.push(list[index]);
      }
    return selected;
  };
  const images = roundRobin(ranked.map((list) => list.filter((record) => EVIDENCE_IMAGE_TYPES.has(record.mimeType))), REPAIR_EVIDENCE_LIMITS.images);
  const text = roundRobin(ranked.map((list) => list.filter((record) => EVIDENCE_TEXT_TYPES.has(record.mimeType))), REPAIR_EVIDENCE_LIMITS.attachments - images.length);
  return [...images, ...text];
}

/** Reserve bytes for every represented case and text artifact before loading. */
export function repairTextBudgets(records: RepairEvidenceArtifact[], total = 200_000): Map<number, number> {
  const text = records.filter(record => EVIDENCE_TEXT_TYPES.has(record.mimeType));
  const cases = new Set(text.map(record => record.testRunItemId));
  return new Map(text.map(record => [record.id, Math.min(64_000,
    Math.floor(total / Math.max(1, cases.size) / text.filter(other => other.testRunItemId === record.testRunItemId).length))]));
}
