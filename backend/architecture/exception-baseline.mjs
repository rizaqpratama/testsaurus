import path from 'node:path';

export function validateExceptionBaseline(exceptions) {
  const fields = ['from', 'import', 'reason', 'ownerIssue', 'removalCondition'];
  if (!Array.isArray(exceptions) || exceptions.some((entry) =>
    !entry || fields.some((field) => typeof entry[field] !== 'string' || !entry[field].trim()) ||
    !entry.from.startsWith('src/') || path.posix.normalize(entry.from) !== entry.from || entry.from.includes('\\') ||
    entry.from.includes('*') || entry.import.includes('*') ||
    (entry.kind !== undefined && entry.kind !== 'metadata') ||
    (entry.kind === 'metadata' && !(entry.from.endsWith('.entity.ts') || entry.from === 'src/platform/database/database.config.ts'))
  )) throw new Error('Architecture exceptions require exact src paths, imports, nonempty rationale/owner/removal condition, and a valid metadata location.');
  const keys = exceptions.map((entry) => JSON.stringify([entry.from, entry.import]));
  if (new Set(keys).size !== keys.length) throw new Error('Duplicate architecture import exceptions.');
  return exceptions;
}
