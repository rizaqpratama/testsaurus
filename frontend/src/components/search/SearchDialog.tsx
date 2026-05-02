'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/store';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import type { TestCaseStatus, TestCasePriority, Folder, Tag } from '@/types';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import Input from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import TagSelector from '@/components/ui/TagSelector';
import FolderSelector from '@/components/ui/FolderSelector';
import { cn } from '@/lib/cn';

type SearchResult = {
  id: number;
  refId: string;
  title: string;
  projectId: number;
  folderId?: number | null;
  status: string;
  priority: string;
  similarity?: number;
  folder?: { name: string } | null;
};

// ─── Status / priority class maps ────────────────────────────────────────────

const TC_STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  active: 'bg-[var(--chart-2)]/20 text-[var(--chart-2)]',
  deprecated: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const TC_PRIORITY_CLASS: Record<TestCasePriority, string> = {
  low: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  medium: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  high: 'bg-[var(--gold)]/20 text-[var(--gold)]',
  critical: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

// ─── Result row ───────────────────────────────────────────────────────────────

function ResultRow({
  tc,
  highlighted,
  onClick,
}: {
  tc: SearchResult;
  highlighted: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        'w-full flex items-start gap-3 px-4 py-3 text-left transition-colors',
        highlighted
          ? 'bg-[var(--accent)]/10'
          : 'hover:bg-[var(--surface-300)]',
      )}
      onClick={onClick}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          {tc.refId && (
            <span className="font-mono text-xs text-[var(--muted-foreground)] shrink-0">
              {tc.refId}
            </span>
          )}
          {tc.refId && <span className="text-[var(--border)] text-xs">·</span>}
          <span className="text-sm font-medium text-[var(--foreground)] truncate">
            {tc.title}
          </span>
        </div>
        {tc.folder && (
          <span className="text-xs text-[var(--muted-foreground)]">
            {tc.folder.name}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
        {tc.similarity !== undefined && (
          <span className="text-xs text-[var(--muted-foreground)] font-mono">
            {Math.round(tc.similarity * 100)}%
          </span>
        )}
        <span className={cn('inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium', TC_STATUS_CLASS[tc.status as TestCaseStatus])}>
          {tc.status}
        </span>
        <span className={cn('inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium', TC_PRIORITY_CLASS[tc.priority as TestCasePriority])}>
          {tc.priority}
        </span>
      </div>
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function SearchDialog() {
  const { activeModal, closeModal, activeProjectId } = useAppStore();
  const open = activeModal === 'search';
  const router = useRouter();

  const [q, setQ] = useState('');
  const [scopeToProject, setScopeToProject] = useState(true);
  const [semanticMode, setSemanticMode] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  // Filter state
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [metadataFilters, setMetadataFilters] = useState<{ key: string; value: string }[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeFilterCount = (selectedFolderId ? 1 : 0) + selectedTagIds.length + metadataFilters.length;

  // Load folders and tags when dialog opens
  useEffect(() => {
    if (open && activeProjectId) {
      Promise.all([
        foldersApi.getTree(activeProjectId).then(r => r.data),
        tagsApi.listByProject(activeProjectId).then(r => r.data),
      ]).then(([foldersData, tagsData]) => {
        setFolders(foldersData || []);
        setTags(tagsData || []);
      }).catch(() => {});
    }
  }, [open, activeProjectId]);

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setQ('');
      setResults([]);
      setTotal(0);
      setHighlighted(0);
      setSemanticMode(false);
      setSelectedFolderId(null);
      setSelectedTagIds([]);
      setMetadataFilters([]);
      setFiltersExpanded(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!q.trim()) {
      setResults([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    const delay = semanticMode ? 500 : 300;
    debounceRef.current = setTimeout(async () => {
      try {
        if (semanticMode && activeProjectId) {
          const tagNames = selectedTagIds.length > 0 
            ? tags.filter(t => selectedTagIds.includes(t.id)).map(t => t.name)
            : undefined;
          const res = await testCasesApi.searchSemantic(activeProjectId, q.trim(), 10, {
            tags: tagNames,
            folderId: selectedFolderId || undefined,
          });
          setResults(res.data as SearchResult[]);
          setTotal(res.data.length);
        } else {
          const projectId = scopeToProject && activeProjectId ? activeProjectId : undefined;
          const tagNames = selectedTagIds.length > 0 
            ? tags.filter(t => selectedTagIds.includes(t.id)).map(t => t.name)
            : undefined;
          const res = await testCasesApi.search({ 
            q: q.trim(), 
            projectId, 
            folderId: selectedFolderId || undefined,
            tags: tagNames,
            metadata: metadataFilters.length > 0 ? metadataFilters : undefined,
            limit: 10 
          });
          setResults(res.data as SearchResult[]);
          setTotal(res.meta.total);
        }
        setHighlighted(0);
      } catch {
        setResults([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    }, delay);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [q, scopeToProject, semanticMode, activeProjectId, selectedFolderId, selectedTagIds, metadataFilters, tags]);

  function navigate(tc: SearchResult) {
    router.push(`/projects/${tc.projectId}/test-cases/${tc.id}`);
    closeModal();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && results[highlighted]) {
      navigate(results[highlighted]);
    }
  }

  const viewAllHref = activeProjectId && scopeToProject
    ? `/projects/${activeProjectId}/test-cases?q=${encodeURIComponent(q)}`
    : `/test-cases?q=${encodeURIComponent(q)}`;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) closeModal(); }}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-xl p-0 overflow-hidden top-[15%] -translate-y-0 shadow-none ring-0 [&_[data-slot=dialog-content]]:p-0 [&_[data-slot=dialog-content]]:shadow-none [&_[data-slot=dialog-content]]:ring-0"
      >
        {/* Search input row */}
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
          <svg className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <div className="flex-1 min-w-0">
            <Input
              ref={inputRef}
              type="text"
              placeholder="Search test cases…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleKeyDown}
              className="w-full focus-visible:ring-0 focus-visible:border-0"
            />
          </div>
          {loading && <Spinner className="w-4 h-4 shrink-0" />}
          {activeProjectId && (
            <button
              onClick={() => {
                const next = !scopeToProject;
                setScopeToProject(next);
                if (!next) setSemanticMode(false);
                setHighlighted(0);
              }}
              className={cn(
                'shrink-0 text-xs px-2 py-0.5 rounded-full border transition-colors',
                scopeToProject
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--border-medium)]',
              )}
            >
              {scopeToProject ? 'This project' : 'All projects'}
            </button>
          )}
            {activeProjectId && scopeToProject && (
            <button
              onClick={() => { setSemanticMode((v) => !v); setHighlighted(0); setResults([]); }}
              title={semanticMode ? 'Switch to keyword search' : 'Switch to semantic (AI) search'}
              className={cn(
                'shrink-0 text-xs px-2 py-0.5 rounded-full border transition-colors',
                semanticMode
                  ? 'border-[var(--chart-3)] bg-[var(--chart-3)]/20 text-[var(--chart-3)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--border-medium)]',
              )}
            >
              {semanticMode ? '✦ AI' : 'AI'}
            </button>
          )}
        </div>

        {/* Filters section */}
        {activeProjectId && (
          <div className="border-b border-[var(--border)]">
            <button
              onClick={() => setFiltersExpanded(!filtersExpanded)}
              className="flex items-center gap-1.5 px-4 py-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors w-full"
            >
              <svg 
                className={cn('w-3 h-3 transition-transform', filtersExpanded && 'rotate-90')} 
                fill="none" viewBox="0 0 24 24" stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="bg-[var(--accent)] text-[var(--accent-foreground)] px-1.5 py-0.5 rounded-full text-[10px]">
                  {activeFilterCount}
                </span>
              )}
            </button>
            
            {filtersExpanded && (
              <div className="px-4 pb-3 flex flex-wrap gap-3 items-start">
                {/* Folder filter */}
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[var(--muted-foreground)] uppercase tracking-wide">Folder</label>
                  <FolderSelector
                    folders={folders}
                    selectedId={selectedFolderId}
                    onSelect={(id) => { setSelectedFolderId(id); setHighlighted(0); }}
                  />
                </div>

                {/* Tags filter */}
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[var(--muted-foreground)] uppercase tracking-wide">Tags</label>
                  <TagSelector
                    allTags={tags}
                    selectedIds={selectedTagIds}
                    onSelect={(id) => { setSelectedTagIds(prev => [...prev, id]); setHighlighted(0); }}
                    onDeselect={(id) => { setSelectedTagIds(prev => prev.filter(i => i !== id)); setHighlighted(0); }}
                    onCreate={async (name) => {
                      const res = await tagsApi.create(activeProjectId!, { name });
                      return res.data;
                    }}
                  />
                </div>

                {/* Metadata filters */}
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[var(--muted-foreground)] uppercase tracking-wide">Metadata</label>
                  <div className="flex flex-wrap gap-1">
                    {metadataFilters.map((meta, idx) => (
                      <div key={idx} className="flex items-center gap-1 bg-[var(--surface-300)] rounded px-1.5 py-0.5">
                        <span className="text-[10px] text-[var(--foreground)]">{meta.key}:{meta.value}</span>
                        <button
                          onClick={() => { setMetadataFilters(f => f.filter((_, i) => i !== idx)); setHighlighted(0); }}
                          className="text-[var(--muted-foreground)] hover:text-[var(--destructive)]"
                        >
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() => {
                        const key = prompt('Metadata key:');
                        if (key) {
                          const value = prompt('Metadata value:');
                          if (value) {
                            setMetadataFilters([...metadataFilters, { key, value }]);
                            setHighlighted(0);
                          }
                        }
                      }}
                      className="text-[10px] text-[var(--accent)] hover:underline"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {/* Clear filters */}
                {activeFilterCount > 0 && (
                  <button
                    onClick={() => { setSelectedFolderId(null); setSelectedTagIds([]); setMetadataFilters([]); setHighlighted(0); }}
                    className="text-[10px] text-[var(--muted-foreground)] hover:text-[var(--destructive)] self-end"
                  >
                    Clear all
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Results area */}
        <div className="max-h-[55vh] overflow-y-auto">
          {!q.trim() ? (
            <p className="text-xs text-[var(--muted-foreground)] px-4 py-6 text-center">
              Start typing to search…
            </p>
          ) : results.length === 0 && !loading ? (
            <p className="text-xs text-[var(--muted-foreground)] px-4 py-6 text-center">
              No results for &ldquo;{q}&rdquo;
            </p>
          ) : (
            <div>
              {results.map((tc, i) => (
                <ResultRow
                  key={tc.id}
                  tc={tc}
                  highlighted={i === highlighted}
                  onClick={() => navigate(tc)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--border)] px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-3 text-xs text-[var(--muted-foreground)]">
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded border border-[var(--border)] font-mono text-[10px]">↑↓</kbd>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded border border-[var(--border)] font-mono text-[10px]">↩</kbd>
              open
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded border border-[var(--border)] font-mono text-[10px]">esc</kbd>
              close
            </span>
          </div>
          {results.length > 0 && !semanticMode && total > 10 && (
            <Link
              href={viewAllHref}
              onClick={closeModal}
              className="text-xs text-[var(--accent)] hover:underline"
            >
              {total} results · View all →
            </Link>
          )}
          {results.length > 0 && (semanticMode || total <= 10) && (
            <span className="text-xs text-[var(--muted-foreground)]">
              {semanticMode ? `${total} semantic match${total !== 1 ? 'es' : ''}` : `${total} result${total !== 1 ? 's' : ''}`}
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
