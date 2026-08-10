'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useFolderPath } from '@/hooks/useFolderPath';

/** Ancestors kept visible on the right when the trail is collapsed. */
const VISIBLE_TAIL = 2;

interface FolderBreadcrumbProps {
  projectId: number;
  /**
   * The folder that *contains* the current page — the deepest linked crumb.
   * Null for items at the project root. On a folder page this is the folder's
   * own `parentId`; on a test case page it is the test case's `folderId`.
   */
  folderId: number | null;
  /** The current page itself: a folder name or a test case title. Never a link. */
  currentLabel: string;
  /** Trailing controls pinned to the right of the row (e.g. the split view toggle). */
  rightSlot?: React.ReactNode;
}

export default function FolderBreadcrumb({
  projectId,
  folderId,
  currentLabel,
  rightSlot,
}: FolderBreadcrumbProps) {
  const { path } = useFolderPath(projectId, folderId);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => setExpanded(false), [folderId]);

  // Hiding a single crumb behind "…" saves no space, so only collapse once at
  // least two would go away.
  const collapsible = path.length - VISIBLE_TAIL >= 2;
  const collapsed = collapsible && !expanded;
  const hiddenCount = collapsed ? path.length - VISIBLE_TAIL : 0;
  const visible = collapsed ? path.slice(hiddenCount) : path;

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-2 mb-4 text-sm text-[var(--muted-foreground)]"
    >
      <ol className="flex items-center gap-2 min-w-0">
        <li className="shrink-0">
          <Link
            href={`/projects/${projectId}/test-cases`}
            className="hover:text-[var(--foreground)] transition-colors"
          >
            Test Cases
          </Link>
        </li>

        {collapsed && (
          <li className="flex items-center gap-2 shrink-0">
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-expanded={false}
              aria-label={`Show ${hiddenCount} hidden folders`}
              title={path.slice(0, hiddenCount).map((f) => f.name).join(' / ')}
              className="px-1 rounded hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors"
            >
              …
            </button>
          </li>
        )}

        {visible.map((folder) => (
          <li key={folder.id} className="flex items-center gap-2 min-w-0">
            <span aria-hidden="true" className="shrink-0">/</span>
            <Link
              href={`/projects/${projectId}/folders/${folder.id}`}
              title={folder.name}
              className="truncate max-w-[10rem] hover:text-[var(--foreground)] transition-colors"
            >
              {folder.name}
            </Link>
          </li>
        ))}

        <li className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className="shrink-0">/</span>
          <span aria-current="page" className="text-[var(--foreground)] truncate">
            {currentLabel}
          </span>
        </li>
      </ol>

      {rightSlot && <div className="ml-auto shrink-0">{rightSlot}</div>}
    </nav>
  );
}
