// Frozen migration replay rules as of c42a496. Keep independent of live Execution policy.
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
