import type { ReactNode } from 'react';

/**
 * Escapes regex metacharacters so a query like "a+b (c)" is matched literally
 * rather than compiled as a pattern — search input is arbitrary user text.
 */
export function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Wraps every case-insensitive occurrence of `query` in `text` with a
 * highlight span, returning the pieces as React nodes.
 *
 * Returns the text unchanged when the query is empty or absent, so a
 * fuzzy-only match (where the term never appears literally) renders plainly
 * instead of throwing or highlighting nothing.
 */
export function highlightMatch(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (!trimmed || !text) return text;

  const parts = text.split(new RegExp(`(${escapeRegExp(trimmed)})`, 'gi'));
  if (parts.length === 1) return text;

  return parts.map((part, i) =>
    // Split with one capture group puts the matches at odd indices.
    i % 2 === 1 ? (
      <mark
        key={i}
        className="rounded-[2px] bg-[var(--gold)]/25 text-[var(--foreground)] px-0.5"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
