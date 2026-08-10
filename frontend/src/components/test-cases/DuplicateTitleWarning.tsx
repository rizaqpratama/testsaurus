'use client';

import Link from 'next/link';
import type { TestCaseTitleConflict } from '@/types';

/** `refId` is nullable for pre-prefix and restored data; mirror the create-time fallback. */
export function conflictRefLabel(conflict: TestCaseTitleConflict): string {
  return conflict.refId ?? `TC-${conflict.id}`;
}

/**
 * Soft warning under the title field. Names the first colliding test case and
 * links it in a new browser tab so the user can compare without losing the
 * form they're filling in.
 */
export default function DuplicateTitleWarning({
  projectId,
  duplicates,
}: {
  projectId: number;
  duplicates: TestCaseTitleConflict[];
}) {
  if (duplicates.length === 0) return null;

  const [first, ...rest] = duplicates;

  return (
    <div
      role="status"
      className="mt-1.5 flex items-center gap-1.5 rounded-md border border-[var(--gold)]/20 bg-[var(--gold)]/10 px-2.5 py-1.5 text-xs text-[var(--gold)]"
    >
      <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 9v2m0 4h.01M12 4a8 8 0 100 16 8 8 0 000-16z"
        />
      </svg>
      <span className="truncate">
        Duplicate name — already used by{' '}
        <Link
          href={`/projects/${projectId}/test-cases/${first.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium underline underline-offset-2"
        >
          {conflictRefLabel(first)}
        </Link>
        {rest.length > 0 && ` and ${rest.length} other${rest.length > 1 ? 's' : ''}`}
      </span>
    </div>
  );
}
