'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Folder as FolderIcon, Plus, FolderPlus } from 'lucide-react';
import { useAppStore } from '@/store';
import { foldersApi } from '@/lib/api/folders';
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';
import { cn } from '@/lib/cn';
import type { Folder } from '@/types';

// ─── Folder tree node ─────────────────────────────────────────────────────────

function containsActiveFolder(folder: Folder, activeFolderId: number | null): boolean {
  if (!activeFolderId) return false;
  if (folder.id === activeFolderId) return true;
  return folder.children?.some((c) => containsActiveFolder(c, activeFolderId)) ?? false;
}

function FolderNode({
  folder,
  projectId,
  activeFolderId,
  depth = 0,
}: {
  folder: Folder;
  projectId: number;
  activeFolderId: number | null;
  depth?: number;
}) {
  const isActive = folder.id === activeFolderId;
  const hasChildren = (folder.children?.length ?? 0) > 0;
  // Start expanded if this folder or a descendant is active
  const [expanded, setExpanded] = useState(() => containsActiveFolder(folder, activeFolderId));

  // Re-expand when active folder changes
  useEffect(() => {
    if (containsActiveFolder(folder, activeFolderId)) setExpanded(true);
  }, [activeFolderId, folder]);

  return (
    <div>
      <div
        className={cn(
          'flex items-center gap-1 py-1 rounded-md cursor-pointer group',
          isActive
            ? 'bg-[var(--secondary)] text-[var(--foreground)]'
            : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]',
        )}
        style={{ paddingLeft: `${8 + depth * 12}px`, paddingRight: '6px' }}
      >
        <button
          onClick={(e) => { e.preventDefault(); setExpanded((v) => !v); }}
          className={cn(
            'shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            !hasChildren && 'invisible pointer-events-none',
          )}
        >
          <ChevronRight className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')} />
        </button>
        <FolderIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <Link
          href={`/projects/${projectId}/folders/${folder.id}`}
          className="flex-1 truncate text-xs"
        >
          {folder.name}
        </Link>
      </div>
      {expanded && hasChildren && (
        <div>
          {folder.children.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              projectId={projectId}
              activeFolderId={activeFolderId}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

export default function TestCaseSidebar({ projectId }: { projectId: number }) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const { openModal, foldersVersion, userReady } = useAppStore();
  const pathname = usePathname();
  const canWriteFolders = useHasScope(Scope.WRITE_FOLDERS);
  const canWriteTestCases = useHasScope(Scope.WRITE_TEST_CASES);

  useEffect(() => {
    if (!userReady) return;
    foldersApi.getTree(projectId).then((r) => setFolders(r.data));
  }, [projectId, userReady, foldersVersion]);

  // Derive active folder from URL: /folders/[id]
  const folderMatch = pathname.match(/\/folders\/(\d+)/);
  const activeFolderId = folderMatch ? Number(folderMatch[1]) : null;

  const isOnRoot = /\/test-cases$/.test(pathname);

  return (
    <aside className="w-52 shrink-0 border-r border-[var(--border)] bg-[var(--sidebar)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <Link
          href={`/projects/${projectId}/test-cases`}
          className={cn(
            'text-xs font-semibold uppercase tracking-wider transition-colors',
            isOnRoot
              ? 'text-[var(--foreground)]'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
          )}
        >
          Test Cases
        </Link>
        <div className="flex items-center gap-0.5">
          {canWriteFolders && (
            <button
              title="New folder"
              onClick={() => openModal('create-folder', { projectId })}
              className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          )}
          {canWriteTestCases && (
            <Link
              href={`/projects/${projectId}/test-cases/new`}
              title="New test case"
              className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]"
            >
              <Plus className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Folder tree */}
      <div className="flex-1 overflow-y-auto p-1.5">
        {folders.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)] px-2 py-3 text-center">
            No folders yet
          </p>
        ) : (
          folders.map((f) => (
            <FolderNode
              key={f.id}
              folder={f}
              projectId={projectId}
              activeFolderId={activeFolderId}
            />
          ))
        )}
      </div>
    </aside>
  );
}
