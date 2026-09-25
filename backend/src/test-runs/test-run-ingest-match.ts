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

export type IngestMatchReason = 'matched' | 'index_mismatch' | 'ambiguous' | 'unmatched';

export type IngestMatch =
  | { item: IngestMatchableItem; reason: 'matched' }
  | { item: null; reason: Exclude<IngestMatchReason, 'matched'> };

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
): IngestMatch {
  const normalized = tryNormalizeTcRefId(result.tcRefId);
  const duplicate = normalized != null && duplicateTcRefIds.has(normalized);

  if (normalized) {
    const exact = executableItems.filter((item) => item.tcRefId === normalized);
    if (!duplicate && exact.length === 1) return { item: exact[0], reason: 'matched' };

    const parsed = parseTcRefId(normalized);
    if (parsed.outlineIdx != null) {
      const refPresent = executableItems.some((item) => sourceRefId(item) === parsed.refId);
      if (refPresent && exact.length === 0) return { item: null, reason: 'index_mismatch' };
    }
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
