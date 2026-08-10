/**
 * Naming rule for duplicated test cases: `"Base (n)"`, lowest free `n`.
 *
 * Shared so the single-case dialog and the bulk action can't drift apart on
 * what a copy is called.
 */

/** How many candidates to try before falling back to an unnumbered name. */
export const MAX_COPY_SUFFIX = 200;

/**
 * Drops a trailing " (n)" so copies of copies don't stack suffixes —
 * duplicating "Foo (1)" should propose "Foo (2)", not "Foo (1) (1)".
 */
export function stripCopySuffix(title: string): string {
  return title.replace(/\s\(\d+\)$/, '');
}

/**
 * The first `"Base (n)"`, n ≥ 1, that isn't already spoken for.
 *
 * `taken` is compared case-insensitively, matching how the backend's
 * title-conflict lookup treats titles. Callers duplicating a batch should add
 * each returned name back into the set so the batch doesn't collide with itself.
 */
export function nextCopyTitle(sourceTitle: string, taken: Set<string>): string {
  const base = stripCopySuffix(sourceTitle.trim());
  const normalized = new Set([...taken].map((t) => t.trim().toLowerCase()));

  for (let n = 1; n <= MAX_COPY_SUFFIX; n++) {
    const candidate = `${base} (${n})`;
    if (!normalized.has(candidate.toLowerCase())) return candidate;
  }
  // Past the probe limit the numbering has stopped being informative; a plain
  // "(copy)" is more honest than a 201st increment.
  return `${base} (copy)`;
}
