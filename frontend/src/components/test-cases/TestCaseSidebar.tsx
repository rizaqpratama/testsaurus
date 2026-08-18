'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { ChevronRight, Folder as FolderIcon, FolderPlus, ChevronDown, ListPlus, Pencil } from 'lucide-react';
import { useAppStore } from '@/store';
import { foldersApi } from '@/lib/api/folders';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useHasScope } from '@/lib/useProjectScope';
import Button from '@/components/ui/Button';
import { Scope } from '@/lib/scopes';
import { cn } from '@/lib/cn';
import { folderAncestorChain, rollUpFolderCounts } from '@/lib/folder-counts';
import type { Folder, TestSuite } from '@/types';

// ─── Folder tree node ─────────────────────────────────────────────────────────

function folderMatchesSearch(folder: Folder, query: string): boolean {
  if (folder.name.toLowerCase().includes(query.toLowerCase())) return true;
  return (folder.children ?? []).some((c) => folderMatchesSearch(c, query));
}

function FolderNode({
  folder,
  projectId,
  activeFolderId,
  searchQuery,
  expandedIds,
  onToggleExpanded,
  counts,
  depth = 0,
}: {
  folder: Folder;
  projectId: number;
  activeFolderId: number | null;
  searchQuery: string;
  /** Owned by the store, so the shape survives this component unmounting. */
  expandedIds: Set<number>;
  onToggleExpanded: (folderId: number, expanded: boolean) => void;
  /** folderId -> test cases in this folder and every folder beneath it. */
  counts: Record<number, number>;
  depth?: number;
}) {
  const isActive = folder.id === activeFolderId;
  const isSearching = searchQuery.length > 0;
  const hasChildren = (folder.children?.length ?? 0) > 0;
  const expanded = expandedIds.has(folder.id);
  const total = counts[folder.id] ?? 0;

  const visibleChildren = isSearching
    ? (folder.children ?? []).filter((c) => folderMatchesSearch(c, searchQuery))
    : (folder.children ?? []);
  const showChildren = isSearching ? visibleChildren.length > 0 : (expanded && hasChildren);

  return (
    <div>
      <Link
        href={`/projects/${projectId}/folders/${folder.id}`}
        className={cn(
          'flex items-center gap-1 py-1 rounded-md cursor-pointer group',
          isActive
            ? 'bg-[var(--secondary)] text-[var(--foreground)]'
            : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]',
        )}
        style={{ paddingLeft: `${8 + depth * 12}px`, paddingRight: '6px' }}
      >
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!isSearching) onToggleExpanded(folder.id, !expanded); }}
          className={cn(
            'shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            (!hasChildren || isSearching) && 'invisible pointer-events-none',
          )}
        >
          <ChevronRight className={cn('w-3 h-3 transition-transform', (expanded || isSearching) && 'rotate-90')} />
        </button>
        <FolderIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <span className="flex-1 truncate text-xs">
          {folder.name}
        </span>
        {/* Everything underneath, not just this folder — a parent whose cases all
            live in children would otherwise read as empty. */}
        {total > 0 && (
          <span
            className="shrink-0 text-[11px] tabular-nums text-[var(--muted-foreground)]"
            title={`${total} test case${total === 1 ? '' : 's'} including subfolders`}
          >
            {total}
          </span>
        )}
      </Link>
      {showChildren && (
        <div>
          {visibleChildren.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              projectId={projectId}
              activeFolderId={activeFolderId}
              searchQuery={searchQuery}
              expandedIds={expandedIds}
              onToggleExpanded={onToggleExpanded}
              counts={counts}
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
  const [directCounts, setDirectCounts] = useState<Record<number, number>>({});
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [suitesLoading, setSuitesLoading] = useState(true);
  const [suitesError, setSuitesError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const {
    openModal,
    foldersVersion,
    testSuitesVersion,
    userReady,
    selectedTestSuiteIds,
    setSelectedTestSuiteId,
    expandedFolderIds,
    setFolderExpanded,
    expandFolders,
  } = useAppStore();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const canWriteFolders = useHasScope(Scope.WRITE_FOLDERS);

  // Load suites
  useEffect(() => {
    if (!userReady) return;
    setSuitesLoading(true);
    setSuitesError(false);
    testSuitesApi.list(projectId)
      .then((r) => setSuites(r.data))
      .catch(() => setSuitesError(true))
      .finally(() => setSuitesLoading(false));
  }, [projectId, userReady, testSuitesVersion]);

  // Sync URL suiteId with store
  const urlSuiteId = searchParams.get('suiteId');
  const selectedSuiteId = selectedTestSuiteIds[projectId] ?? (suites.find((s) => s.isDefault)?.id);

  useEffect(() => {
    if (urlSuiteId) {
      const id = Number(urlSuiteId);
      if (!isNaN(id) && id !== selectedTestSuiteIds[projectId]) {
        setSelectedTestSuiteId(projectId, id);
      }
    }
  }, [urlSuiteId, projectId, selectedTestSuiteIds, setSelectedTestSuiteId]);

  // Load folders for selected suite, plus the counts rendered on each row.
  // Counts are project-wide and direct; the roll-up below only sums folders
  // present in this suite's tree, so the extra keys are harmless.
  useEffect(() => {
    if (!userReady || suitesLoading || suitesError) return;
    const suiteId = selectedTestSuiteIds[projectId] ?? suites.find((s) => s.isDefault)?.id;
    foldersApi.getTree(projectId, suiteId).then((r) => setFolders(r.data));
    // A failed count lookup must not blank the tree — rows just lose their number.
    foldersApi
      .getTestCaseCounts(projectId)
      .then((r) => setDirectCounts(r.data))
      .catch(() => setDirectCounts({}));
  }, [projectId, userReady, foldersVersion, selectedTestSuiteIds, suites, suitesLoading, suitesError]);

  const totalCounts = useMemo(() => rollUpFolderCounts(folders, directCounts), [folders, directCounts]);

  const handleSuiteChange = useCallback((suiteId: number) => {
    setSelectedTestSuiteId(projectId, suiteId);
    const params = new URLSearchParams(searchParams.toString());
    params.set('suiteId', String(suiteId));
    router.replace(`${pathname}?${params.toString()}`);
  }, [projectId, searchParams, pathname, router, setSelectedTestSuiteId]);

  // Derive active folder from URL: /folders/[id]
  const folderMatch = pathname.match(/\/folders\/(\d+)/);
  const activeFolderId = folderMatch ? Number(folderMatch[1]) : null;

  // Reveal the folder being viewed without collapsing anything the user opened
  // themselves — `expandFolders` is additive and no-ops once the chain is open.
  useEffect(() => {
    if (activeFolderId == null || folders.length === 0) return;
    const chain = folderAncestorChain(folders, activeFolderId);
    if (chain.length > 0) expandFolders(projectId, chain);
  }, [activeFolderId, folders, projectId, expandFolders]);

  const expandedIds = useMemo(
    () => new Set(expandedFolderIds[projectId] ?? []),
    [expandedFolderIds, projectId],
  );

  const handleToggleExpanded = useCallback(
    (folderId: number, expanded: boolean) => setFolderExpanded(projectId, folderId, expanded),
    [projectId, setFolderExpanded],
  );

  const isOnRoot = /\/test-cases$/.test(pathname);

  const currentSuite = suites.find((s) => s.id === selectedSuiteId);

  return (
    <aside className="w-52 shrink-0 border-r border-[var(--border)] bg-[var(--sidebar)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <Link href={`/projects/${projectId}/test-cases`}>
          <Button
            variant="cta"
            size="xs"
            className={cn(!isOnRoot && 'opacity-80 hover:opacity-100')}
          >
            Manage TCs
          </Button>
        </Link>
        <div className="flex items-center gap-0.5">
          {canWriteFolders && (
            <button
              title="Add Root Directory"
              onClick={() => openModal('create-folder', { projectId, testSuiteId: selectedSuiteId })}
              className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Suite selector */}
      <div className="px-2 py-1.5 border-b border-[var(--border)] shrink-0">
        {suitesLoading ? (
          <div className="text-xs text-[var(--muted-foreground)] py-1">Loading suites…</div>
        ) : suitesError ? (
          <div className="text-xs text-red-600 py-1">Failed to load test suites.</div>
        ) : suites.length === 0 ? (
          <div className="flex items-center justify-between gap-2 py-1">
            <div className="text-xs text-[var(--muted-foreground)]">No suites</div>
            {canWriteFolders && (
              <button
                title="New test suite"
                onClick={() => openModal('create-test-suite', { projectId })}
                className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] shrink-0"
              >
                <ListPlus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <div className="relative flex-1">
              <select
                value={selectedSuiteId ?? ''}
                onChange={(e) => handleSuiteChange(Number(e.target.value))}
                className="w-full appearance-none bg-[var(--surface-100)] border border-[var(--border)] rounded-md px-2 py-1 pr-7 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              >
                {suites.map((suite) => (
                  <option key={suite.id} value={suite.id}>
                    {suite.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-[var(--muted-foreground)] pointer-events-none" />
            </div>
            {canWriteFolders && currentSuite && (
              <button
                title="Edit test suite"
                onClick={() => openModal('edit-test-suite', { projectId, suite: currentSuite })}
                className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {canWriteFolders && (
              <button
                title="New test suite"
                onClick={() => openModal('create-test-suite', { projectId })}
                className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] shrink-0"
              >
                <ListPlus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search input */}
      <div className="px-2 py-1.5 border-b border-[var(--border)] shrink-0">
        <div className="relative">
          <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted-foreground)] pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search folders…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-7 pr-7 py-1 text-xs bg-[var(--surface-200)] border border-[var(--border)] rounded-md text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Folder tree */}
      <div className="flex-1 overflow-y-auto p-1.5">
        {(() => {
          const visibleFolders = searchQuery
            ? folders.filter((f) => folderMatchesSearch(f, searchQuery))
            : folders;
          if (visibleFolders.length === 0) {
            return (
              <p className="text-xs text-[var(--muted-foreground)] px-2 py-3 text-center">
                {searchQuery ? 'No folders match' : currentSuite ? `No folders in ${currentSuite.name}` : 'No folders yet'}
              </p>
            );
          }
          return visibleFolders.map((f) => (
            <FolderNode
              key={f.id}
              folder={f}
              projectId={projectId}
              activeFolderId={activeFolderId}
              searchQuery={searchQuery}
              expandedIds={expandedIds}
              onToggleExpanded={handleToggleExpanded}
              counts={totalCounts}
            />
          ));
        })()}
      </div>
    </aside>
  );
}
