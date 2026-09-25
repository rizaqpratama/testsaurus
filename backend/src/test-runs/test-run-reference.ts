export class InvalidTestCaseReferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTestCaseReferenceError';
  }
}

export function normalizeSourceRefId(value: string | null | undefined): string | null {
  if (value == null || value.trim() === '') return null;
  const normalized = value.trim().replace(/^@/, '');
  if (!normalized) return null;
  if (/\s/.test(normalized)) {
    throw new InvalidTestCaseReferenceError('Test-case reference IDs cannot contain whitespace');
  }
  if (normalized.includes('#')) {
    throw new InvalidTestCaseReferenceError('Source test-case reference IDs cannot contain #');
  }
  return normalized;
}

export function buildRowTcRefId(refId: string | null, outlineIdx: number): string | null {
  if (refId == null) return null;
  if (!Number.isSafeInteger(outlineIdx) || outlineIdx < 0) {
    throw new InvalidTestCaseReferenceError('Outline row index must be a non-negative integer');
  }
  return `${refId}#${outlineIdx}`;
}

export function normalizeTcRefId(value: string): string {
  const normalized = value.trim().replace(/^@/, '');
  if (!normalized || /\s/.test(normalized)) {
    throw new InvalidTestCaseReferenceError('tcRefId must be a nonblank value without whitespace');
  }
  const separator = normalized.lastIndexOf('#');
  if (separator < 0) return normalizeSourceRefId(normalized)!;
  const refId = normalizeSourceRefId(normalized.slice(0, separator));
  const rawIndex = normalized.slice(separator + 1);
  if (!refId || !/^\d+$/.test(rawIndex)) {
    throw new InvalidTestCaseReferenceError('Outline tcRefId must use REF#IDX with a non-negative integer index');
  }
  const outlineIdx = Number(rawIndex);
  if (!Number.isSafeInteger(outlineIdx)) {
    throw new InvalidTestCaseReferenceError('Outline tcRefId index is outside the supported integer range');
  }
  return buildRowTcRefId(refId, outlineIdx)!;
}

export function parseTcRefId(value: string): { refId: string; outlineIdx: number | null } {
  const tcRefId = normalizeTcRefId(value);
  const separator = tcRefId.lastIndexOf('#');
  if (separator < 0) return { refId: tcRefId, outlineIdx: null };
  return {
    refId: tcRefId.slice(0, separator),
    outlineIdx: Number(tcRefId.slice(separator + 1)),
  };
}

export function parseOutlineRowRef(value: string): { refId: string; outlineIdx: number } {
  const parsed = parseTcRefId(value);
  if (parsed.outlineIdx == null) {
    throw new InvalidTestCaseReferenceError('Outline row reference must use REF#IDX');
  }
  return { refId: parsed.refId, outlineIdx: parsed.outlineIdx };
}
