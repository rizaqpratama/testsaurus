'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { ChevronRight, Folder as FolderIcon, Plus, FolderPlus, ChevronDown, ListPlus, Pencil } from 'lucide-react';
import { useAppStore } from '@/store';
import { foldersApi } from '@/lib/api/folders';
import { testSuitesApi } from '@/lib/api/test-suites';
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';
import { cn } from '@/lib/cn';
import type { Folder, TestSuite } from '@/types';

// ─── Folder tree node ─────────────────────────────────────────────────────────

function containsActiveFolder(folder: Folder, activeFolderId: number | null): boolean {
  if (!activeFolderId) return false;
  if (folder.id === activeFolderId) return true;
  return folder.children?.some((c) => containsActiveFolder(c, activeFolderId)) ?? false;
}

function folderMatchesSearch(folder: Folder, query: string): boolean {
  if (folder.name.toLowerCase().includes(query.toLowerCase())) return true;
  return (folder.children ?? []).some((c) => folderMatchesSearch(c, query));
}

function FolderNode({
  folder,
  projectId,
  activeFolderId,
  searchQuery,
  depth = 0,
}: {
  folder: Folder;
  projectId: number;
  activeFolderId: number | null;
  searchQuery: string;
  depth?: number;
}) {
  const isActive = folder.id === activeFolderId;
  const isSearching = searchQuery.length > 0;
  const hasChildren = (folder.children?.length ?? 0) > 0;
  const [expanded, setExpanded] = useState(() => containsActiveFolder(folder, activeFolderId));

  useEffect(() => {
    if (containsActiveFolder(folder, activeFolderId)) setExpanded(true);
  }, [activeFolderId, folder]);

  const visibleChildren = isSearching
    ? (folder.children ?? []).filter((c) => folderMatchesSearch(c, searchQuery))
    : (folder.children ?? []);
  const showChildren = isSearching ? visibleChildren.length > 0 : (expanded && hasChildren);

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
          onClick={(e) => { e.preventDefault(); if (!isSearching) setExpanded((v) => !v); }}
          className={cn(
            'shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            (!hasChildren || isSearching) && 'invisible pointer-events-none',
          )}
        >
          <ChevronRight className={cn('w-3 h-3 transition-transform', (expanded || isSearching) && 'rotate-90')} />
        </button>
        <FolderIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <Link
          href={`/projects/${projectId}/folders/${folder.id}`}
          className="flex-1 truncate text-xs"
        >
          {folder.name}
        </Link>
      </div>
      {showChildren && (
        <div>
          {visibleChildren.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              projectId={projectId}
              activeFolderId={activeFolderId}
              searchQuery={searchQuery}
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
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [suitesLoading, setSuitesLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const { openModal, foldersVersion, testSuitesVersion, userReady, selectedTestSuiteIds, setSelectedTestSuiteId } = useAppStore();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const canWriteFolders = useHasScope(Scope.WRITE_FOLDERS);
  const canWriteTestCases = useHasScope(Scope.WRITE_TEST_CASES);

  // Load suites
  useEffect(() => {
    if (!userReady) return;
    setSuitesLoading(true);
    testSuitesApi.list(projectId).then((r) => {
      setSuites(r.data);
      setSuitesLoading(false);
    });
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

  // Load folders for selected suite
  useEffect(() => {
    if (!userReady || suitesLoading) return;
    const suiteId = selectedTestSuiteIds[projectId] ?? suites.find((s) => s.isDefault)?.id;
    foldersApi.getTree(projectId, suiteId).then((r) => setFolders(r.data));
  }, [projectId, userReady, foldersVersion, selectedTestSuiteIds, suites, suitesLoading]);

  const handleSuiteChange = useCallback((suiteId: number) => {
    setSelectedTestSuiteId(projectId, suiteId);
    const params = new URLSearchParams(searchParams.toString());
    params.set('suiteId', String(suiteId));
    router.replace(`${pathname}?${params.toString()}`);
  }, [projectId, searchParams, pathname, router, setSelectedTestSuiteId]);

  // Derive active folder from URL: /folders/[id]
  const folderMatch = pathname.match(/\/folders\/(\d+)/);
  const activeFolderId = folderMatch ? Number(folderMatch[1]) : null;

  const isOnRoot = /\/test-cases$/.test(pathname);

  const currentSuite = suites.find((s) => s.id === selectedSuiteId);

  return (
    <aside className="w-52 shrink-0 border-r border-[var(--border)] bg-[var(--sidebar)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <Link
          href={`/projects/${projectId}/test-cases`}
          className={cn(
            'text-xs font-semibold transition-colors',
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
              onClick={() => openModal('create-folder', { projectId, testSuiteId: selectedSuiteId })}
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

      {/* Suite selector */}
      <div className="px-2 py-1.5 border-b border-[var(--border)] shrink-0">
        {suitesLoading ? (
          <div className="text-xs text-[var(--muted-foreground)] py-1">Loading suites…</div>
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
            />
          ));
        })()}
      </div>
    </aside>
  );
}
