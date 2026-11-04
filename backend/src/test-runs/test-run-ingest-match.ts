import { InvalidTestCaseReferenceError, normalizeTcRefId, parseTcRefId } from './test-run-reference';

export type IngestMatchableItem = {
  id: number;
  tcRefId: string | null;
  testCaseId: number;
  snapshotTitle?: string | null;
  testCase?: { title?: string | null } | null;
};

export type IngestCandidate = {
  tcRefId?: string;
  testCaseId?: number;
  title?: string;
};

export type IngestMatchReason = 'matched' | 'drift_index_fallback' | 'index_mismatch' | 'ambiguous' | 'duplicate_ref' | 'invalid_ref' | 'unmatched';

export type IngestMatch =
  | { item: IngestMatchableItem; reason: 'matched' | 'drift_index_fallback' }
  | { item: null; reason: 'index_mismatch' | 'ambiguous' | 'duplicate_ref' | 'invalid_ref' | 'unmatched' };

export function tryNormalizeTcRefId(value: string | undefined | null): string | null {
  if (value == null || value.trim() === '') return null;
  try {
    return normalizeTcRefId(value);
  } catch (error) {
    if (error instanceof InvalidTestCaseReferenceError) return null;
    throw error;
  }
}

export function collectDuplicateTcRefIds(results: IngestCandidate[]): Set<string> {
  const counts = new Map<string, number>();
  for (const result of results) {
    const normalized = tryNormalizeTcRefId(result.tcRefId);
    if (!normalized) continue;
    counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
  }
  return new Set(
    [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id),
  );
}

/**
 * Counts the reported result refs that carry an explicit outline row index,
 * grouped by their base ref. Used to decide whether a REF#IDX result whose row
 * is not selected can be attributed to the plain (unexpanded) scenario item —
 * only unambiguous drift (a single reported row) may fall through.
 */
export function collectRowTcRefIdCounts(results: IngestCandidate[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const result of results) {
    const normalized = tryNormalizeTcRefId(result.tcRefId);
    if (!normalized) continue;
    try {
      const parsed = parseTcRefId(normalized);
      if (parsed.outlineIdx == null) continue;
      counts.set(parsed.refId, (counts.get(parsed.refId) ?? 0) + 1);
    } catch {
      continue;
    }
  }
  return counts;
}

function resolvedTitle(item: IngestMatchableItem): string {
  return (item.snapshotTitle ?? item.testCase?.title ?? '').trim().toLowerCase();
}

function sourceRefId(item: IngestMatchableItem): string | null {
  if (!item.tcRefId) return null;
  try {
    return parseTcRefId(item.tcRefId).refId;
  } catch {
    return null;
  }
}

/** A well-formed REF#IDX for a known ref with no selected child must not fall through to a sibling. */
export function matchIngestResult(
  result: IngestCandidate,
  executableItems: IngestMatchableItem[],
  duplicateTcRefIds: Set<string>,
  rowTcRefIdCounts?: Map<string, number>,
): IngestMatch {
  const normalized = tryNormalizeTcRefId(result.tcRefId);
  const duplicate = normalized != null && duplicateTcRefIds.has(normalized);

  if (result.tcRefId?.trim() && !normalized) return { item: null, reason: 'invalid_ref' };
  if (normalized) {
    if (duplicate) return { item: null, reason: 'duplicate_ref' };
    const exact = executableItems.filter((item) => item.tcRefId === normalized);
    if (exact.length === 1) return { item: exact[0], reason: 'matched' };
    if (exact.length > 1) return { item: null, reason: 'ambiguous' };

    const parsed = parseTcRefId(normalized);
    if (parsed.outlineIdx != null) {
      const family = executableItems.filter((item) => sourceRefId(item) === parsed.refId);
      if (family.length > 0 && exact.length === 0) {
        // Contract drift: the automation reported an outline row (REF#IDX) while Testsaurus
        // only holds the plain (unexpanded) scenario REF under the same tag. Attribute the
        // row's outcome to the plain item — but only when attribution is unambiguous:
        // exactly one item carries the ref, it is the plain one, and the report contains
        // exactly one row-indexed result for that ref. Anything else stays index_mismatch
        // so drift is surfaced instead of being silently folded into sibling items.
        const plainItems = family.filter((item) => parseTcRefId(item.tcRefId).outlineIdx == null);
        if (
          family.length === 1 &&
          plainItems.length === 1 &&
          (rowTcRefIdCounts?.get(parsed.refId) ?? 0) === 1
        ) {
          return { item: plainItems[0], reason: 'drift_index_fallback' };
        }
        return { item: null, reason: 'index_mismatch' };
      }
    }
    // An explicit identity must never be reassigned by case id or title.
    return { item: null, reason: executableItems.some((item) => sourceRefId(item) === parsed.refId) ? 'index_mismatch' : 'unmatched' };
  }

  let titleCandidates = executableItems;
  if (result.testCaseId != null) {
    const byCase = executableItems.filter((item) => item.testCaseId === result.testCaseId);
    if (byCase.length === 1) return { item: byCase[0], reason: 'matched' };
    if (byCase.length > 1) titleCandidates = byCase;
  }

  const needle = result.title?.trim().toLowerCase() ?? '';
  if (needle) {
    const byTitle = titleCandidates.filter((item) => resolvedTitle(item) === needle);
    if (byTitle.length === 1) return { item: byTitle[0], reason: 'matched' };
    if (byTitle.length > 1) return { item: null, reason: 'ambiguous' };
  }

  return { item: null, reason: 'unmatched' };
}
