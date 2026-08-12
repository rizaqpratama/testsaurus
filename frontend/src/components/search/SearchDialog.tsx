'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { testCasesApi } from '@/lib/api/test-cases';
import type { MetadataKeySuggestion } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import type { TestCaseStatus, TestCasePriority, TestCaseMatch, TestCaseMatchField, Folder, Tag } from '@/types';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import Input from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import TagSelector from '@/components/ui/TagSelector';
import FolderSelector from '@/components/ui/FolderSelector';
import SuggestInput from '@/components/ui/SuggestInput';
import HelpPopover from '@/components/ui/HelpPopover';
import FilterPills, { type FilterPillsValue } from './FilterPills';
import { cn } from '@/lib/cn';
import { highlightMatch } from '@/lib/highlight';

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
  match?: TestCaseMatch;
};

/**
 * Shown when the server reports semantic search is off. Without this the
 * backend returns an empty list, which is indistinguishable from "no matches".
 */
const AI_UNAVAILABLE_REASON = 'AI search unavailable — the server has no embedding API key configured';

/** Module-level so the reference is stable across renders — see `basicFilters`. */
const DEFAULT_FILTER_PREFS: FilterPillsValue = {
  status: ['active'],
  priority: ['critical', 'high', 'medium'],
  coverage: [],
};

/** Labels for the "why did this match" chips. */
const MATCH_FIELD_LABEL: Record<TestCaseMatchField, string> = {
  title: 'title',
  content: 'content',
  refId: 'ref',
  folder: 'folder',
  tag: 'tag',
};

// ─── Status / priority class maps ────────────────────────────────────────────

const TC_STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  active: 'bg-[var(--chart-2)]/20 text-[var(--success-ink)]',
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
  query,
  highlighted,
  onClick,
}: {
  tc: SearchResult;
  query: string;
  highlighted: boolean;
  onClick: () => void;
}) {
  const fields = tc.match?.fields ?? [];
  const matchedTags = tc.match?.tags ?? [];
  const snippet = tc.match?.snippet;
  // A result with no matched field came from a fuzzy hit — the term never
  // appears literally, so say so rather than showing nothing.
  const isFuzzyOnly = tc.match !== undefined && fields.length === 0;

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
              {highlightMatch(tc.refId, query)}
            </span>
          )}
          {tc.refId && <span className="text-[var(--border)] text-xs">·</span>}
          <span className="text-sm font-medium text-[var(--foreground)] truncate">
            {highlightMatch(tc.title, query)}
          </span>
        </div>
        {tc.folder && (
          <span className="text-xs text-[var(--muted-foreground)]">
            {highlightMatch(tc.folder.name, query)}
          </span>
        )}

        {snippet && (
          <p className="mt-1 text-xs text-[var(--muted-foreground)] line-clamp-2">
            {highlightMatch(snippet, query)}
          </p>
        )}

        {(fields.length > 0 || isFuzzyOnly) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-[var(--muted-foreground)]">matched</span>
            {isFuzzyOnly ? (
              <span className="rounded-full bg-[var(--surface-400)] px-1.5 py-0.5 text-[10px] text-[var(--muted-foreground)]">
                similar spelling
              </span>
            ) : (
              fields.map((f) => (
                <span
                  key={f}
                  className="rounded-full bg-[var(--surface-400)] px-1.5 py-0.5 text-[10px] text-[var(--muted-foreground)]"
                >
                  {f === 'tag' && matchedTags.length > 0
                    ? `tag: ${matchedTags.join(', ')}`
                    : MATCH_FIELD_LABEL[f]}
                </span>
              ))
            )}
          </div>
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
  const {
    activeModal, closeModal, activeProjectId, semanticSearchEnabled,
    searchFilterPrefs, setSearchFilterPrefs,
  } = useAppStore();
  const open = activeModal === 'search';
  const router = useRouter();

  // Treated as available until proven otherwise, so the toggle does not flicker
  // to disabled during the initial probe.
  const aiUnavailable = semanticSearchEnabled === false;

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
  const [metadataKeys, setMetadataKeys] = useState<MetadataKeySuggestion[]>([]);
  const [metaKeyDraft, setMetaKeyDraft] = useState('');
  const [metaValueDraft, setMetaValueDraft] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Counts filters applied, not values within them: three tags is still one
  // tag filter. Counting values made the badge climb as you refined a single
  // filter, which read as "you have applied more filters" when you had not.
  //
  // Advanced filters only. The basic pills always have a value, so including
  // them would both permanently light the badge and — via the empty-query
  // bail-out below — fire a filter-only search on every dialog open.
  const activeFilterCount =
    (selectedFolderId ? 1 : 0) +
    (selectedTagIds.length ? 1 : 0) +
    (metadataFilters.length ? 1 : 0);

  // Defaulted rather than assumed: a store persisted before this preference
  // existed has no value for it. The fallback must be a stable reference — the
  // arrays below feed the search effect's dependency list, and a fresh object
  // per render would re-trigger the effect forever.
  const basicFilters = searchFilterPrefs ?? DEFAULT_FILTER_PREFS;
  const { status: statusFilter, priority: priorityFilter, coverage: coverageFilter } = basicFilters;

  // Values recorded against the key currently typed. An unrecognised key simply
  // offers nothing — the field stays free text, which the backend matches by
  // substring anyway.
  const valueSuggestions =
    metadataKeys.find((m) => m.key.toLowerCase() === metaKeyDraft.trim().toLowerCase())?.values ?? [];

  function addMetadataFilter() {
    const key = metaKeyDraft.trim();
    const value = metaValueDraft.trim();
    if (!key || !value) return;
    const exists = metadataFilters.some((m) => m.key === key && m.value === value);
    if (!exists) setMetadataFilters((prev) => [...prev, { key, value }]);
    setMetaKeyDraft('');
    setMetaValueDraft('');
    setHighlighted(0);
  }

  // Load folders and tags when dialog opens
  useEffect(() => {
    if (open && activeProjectId) {
      Promise.all([
        foldersApi.getTree(activeProjectId).then(r => r.data),
        tagsApi.listByProject(activeProjectId).then(r => r.data),
        // Fetched once per open so the key/value inputs suggest without a
        // request per keystroke.
        testCasesApi.getMetadataKeys(activeProjectId).then(r => r.data).catch(() => []),
      ]).then(([foldersData, tagsData, metadataData]) => {
        setFolders(foldersData || []);
        setTags(tagsData || []);
        setMetadataKeys(metadataData || []);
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
      setMetaKeyDraft('');
      setMetaValueDraft('');
      setFiltersExpanded(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // Filters are searchable on their own — previously an empty query bailed
    // out here, so selecting a tag issued no request at all while the filter
    // badge still incremented.
    if (!q.trim() && activeFilterCount === 0) {
      setResults([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    const delay = semanticMode ? 500 : 300;
    debounceRef.current = setTimeout(async () => {
      try {
        // Semantic search needs a query to embed; a filter-only search falls
        // through to the keyword path, which applies filters server-side.
        // `!aiUnavailable` guards the case where the capability probe resolves
        // to false after semantic mode was already switched on.
        if (semanticMode && !aiUnavailable && activeProjectId && q.trim()) {
          const tagNames = selectedTagIds.length > 0 
            ? tags.filter(t => selectedTagIds.includes(t.id)).map(t => t.name)
            : undefined;
          const res = await testCasesApi.searchSemantic(activeProjectId, q.trim(), 10, {
            tags: tagNames,
            folderId: selectedFolderId || undefined,
            metadata: metadataFilters.length > 0 ? metadataFilters : undefined,
            // Omitted when empty so the backend treats the group as unfiltered.
            status: statusFilter.length ? statusFilter : undefined,
            priority: priorityFilter.length ? priorityFilter : undefined,
            automationTestCoverage: coverageFilter.length ? coverageFilter : undefined,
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
            status: statusFilter.length ? statusFilter : undefined,
            priority: priorityFilter.length ? priorityFilter : undefined,
            automationTestCoverage: coverageFilter.length ? coverageFilter : undefined,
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
  }, [q, scopeToProject, semanticMode, aiUnavailable, activeProjectId, selectedFolderId, selectedTagIds, metadataFilters, tags, statusFilter, priorityFilter, coverageFilter]);

  // If the probe lands after the user already enabled semantic mode, drop back
  // to keyword search rather than leaving a lit toggle that does nothing.
  useEffect(() => {
    if (aiUnavailable && semanticMode) setSemanticMode(false);
  }, [aiUnavailable, semanticMode]);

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

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) closeModal(); }}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-2xl p-0 overflow-hidden top-[15%] -translate-y-0 shadow-none ring-0 [&_[data-slot=dialog-content]]:p-0 [&_[data-slot=dialog-content]]:shadow-none [&_[data-slot=dialog-content]]:ring-0"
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
            // A disabled button swallows its own tooltip, so the title lives on
            // the wrapper where it still fires on hover.
            <span title={aiUnavailable ? AI_UNAVAILABLE_REASON : undefined} className="shrink-0">
              <button
                onClick={() => { setSemanticMode((v) => !v); setHighlighted(0); setResults([]); }}
                disabled={aiUnavailable}
                aria-pressed={semanticMode}
                title={
                  aiUnavailable
                    ? undefined
                    : semanticMode ? 'Switch to keyword search' : 'Switch to semantic (AI) search'
                }
                className={cn(
                  'shrink-0 text-xs px-2 py-0.5 rounded-full border transition-colors',
                  'disabled:opacity-50 disabled:cursor-not-allowed',
                  semanticMode
                    ? 'border-[var(--chart-3)] bg-[var(--chart-3)]/20 text-[var(--chart-3)]'
                    : 'border-[var(--border)] text-[var(--muted-foreground)] enabled:hover:border-[var(--border-medium)]',
                )}
              >
                {semanticMode ? '✦ AI' : 'AI'}
              </button>
            </span>
          )}
        </div>

        {activeProjectId && scopeToProject && aiUnavailable && (
          <div
            role="status"
            className="flex items-center gap-1.5 border-b border-[var(--border)] px-4 py-1.5 text-xs text-[var(--gold)] bg-[var(--gold)]/10"
          >
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 4a8 8 0 100 16 8 8 0 000-16z" />
            </svg>
            {AI_UNAVAILABLE_REASON}
          </div>
        )}

        {/* Basic filters — always visible, because they carry defaults and a
            default nobody can see is a default nobody can trust. */}
        {activeProjectId && (
          <FilterPills
            value={basicFilters}
            onChange={(next) => { setSearchFilterPrefs(next); setHighlighted(0); }}
          />
        )}

        {/* Advanced filters */}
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
              <span>Advanced Filter</span>
              {activeFilterCount > 0 && (
                <span className="bg-[var(--accent)] text-[var(--accent-foreground)] px-1.5 py-0.5 rounded-full text-[10px]">
                  {activeFilterCount} active filter{activeFilterCount === 1 ? '' : 's'}
                </span>
              )}
            </button>
            
            {filtersExpanded && (
              <div className="px-4 pb-3 flex flex-col gap-3">
                <div className="flex flex-wrap gap-3 items-start">
                  {/* Folder filter */}
                  <div className="flex flex-col gap-1">
                    <label className="text-[var(--caption)] font-semibold text-[var(--ink)]">Folder</label>
                    <FolderSelector
                      folders={folders}
                      selectedId={selectedFolderId}
                      onSelect={(id) => { setSelectedFolderId(id); setHighlighted(0); }}
                    />
                  </div>

                  {/* Tags filter */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                      <label className="text-[var(--caption)] font-semibold text-[var(--ink)]">Tags</label>
                      <HelpPopover label="a tag">
                        Labels on a test case — for example <em>delivery flow</em>,{' '}
                        <em>pickup flow</em> or <em>external integration</em>.
                      </HelpPopover>
                    </div>
                    <TagSelector
                      allTags={tags}
                      selectedIds={selectedTagIds}
                      onSelect={(id) => { setSelectedTagIds(prev => [...prev, id]); setHighlighted(0); }}
                      onDeselect={(id) => { setSelectedTagIds(prev => prev.filter(i => i !== id)); setHighlighted(0); }}
                      onCreate={async (name) => {
                        const res = await tagsApi.create(activeProjectId!, { name });
                        // Without this the new tag never joins the dropdown, so
                        // it can never be selected — typing in the filter just
                        // manufactured orphan tags.
                        setTags((prev) => [...prev, res.data]);
                        return res.data;
                      }}
                    />
                  </div>

                  {/* Clear filters */}
                  {activeFilterCount > 0 && (
                    <button
                      onClick={() => { setSelectedFolderId(null); setSelectedTagIds([]); setMetadataFilters([]); setMetaKeyDraft(''); setMetaValueDraft(''); setHighlighted(0); }}
                      className="text-[10px] text-[var(--muted-foreground)] hover:text-[var(--destructive)] self-end"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {/* Metadata filters — own row: key + value + Add needs the width */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <label className="text-[var(--caption)] font-semibold text-[var(--ink)]">Metadata</label>
                    <HelpPopover label="metadata">
                      Key/value strings, imported from Cucumber tags. You can see a test case&apos;s
                      metadata at the bottom of its detail screen.
                    </HelpPopover>
                  </div>
                  <div className="flex items-center gap-2">
                    <SuggestInput
                      className="flex-1 min-w-0"
                      aria-label="Metadata key"
                      value={metaKeyDraft}
                      onChange={setMetaKeyDraft}
                      suggestions={metadataKeys.map((m) => m.key)}
                      placeholder="key"
                      onCommit={addMetadataFilter}
                    />
                    <SuggestInput
                      className="flex-1 min-w-0"
                      aria-label="Metadata value"
                      value={metaValueDraft}
                      onChange={setMetaValueDraft}
                      suggestions={valueSuggestions}
                      placeholder="value"
                      onCommit={addMetadataFilter}
                    />
                    <button
                      type="button"
                      onClick={addMetadataFilter}
                      disabled={!metaKeyDraft.trim() || !metaValueDraft.trim()}
                      className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--accent)] hover:bg-[var(--accent)]/10 disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      Add
                    </button>
                  </div>

                  {metadataFilters.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {metadataFilters.map((meta, idx) => (
                        <div key={`${meta.key}:${meta.value}:${idx}`} className="flex items-center gap-1 bg-[var(--surface-300)] rounded px-1.5 py-0.5">
                          <span className="text-[10px] text-[var(--foreground)]">{meta.key}:{meta.value}</span>
                          <button
                            aria-label={`Remove ${meta.key} filter`}
                            onClick={() => { setMetadataFilters(f => f.filter((_, i) => i !== idx)); setHighlighted(0); }}
                            className="text-[var(--muted-foreground)] hover:text-[var(--destructive)]"
                          >
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Results area */}
        <div className="max-h-[55vh] overflow-y-auto">
          {!q.trim() && activeFilterCount === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] px-4 py-6 text-center">
              Start typing, or pick a filter, to search…
            </p>
          ) : results.length === 0 && !loading ? (
            <p className="text-xs text-[var(--muted-foreground)] px-4 py-6 text-center">
              {q.trim() ? <>No results for &ldquo;{q}&rdquo;</> : 'No results for the selected filters'}
            </p>
          ) : (
            <div>
              {results.map((tc, i) => (
                <ResultRow
                  key={tc.id}
                  tc={tc}
                  query={q}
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
          {results.length > 0 && (
            <span className="text-xs text-[var(--muted-foreground)]">
              {semanticMode ? `${total} semantic match${total !== 1 ? 'es' : ''}` : `${total} result${total !== 1 ? 's' : ''}`}
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
