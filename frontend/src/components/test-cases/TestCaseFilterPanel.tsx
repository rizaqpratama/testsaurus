'use client';

import { useEffect, useMemo, useState } from 'react';
import { tagsApi } from '@/lib/api/tags';
import { testCasesApi } from '@/lib/api/test-cases';
import type { MetadataKeySuggestion } from '@/lib/api/test-cases';
import type { Tag } from '@/types';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import TagSelector from '@/components/ui/TagSelector';
import SuggestInput from '@/components/ui/SuggestInput';
import HelpPopover from '@/components/ui/HelpPopover';
import FilterPills, { type FilterPillsValue } from '@/components/search/FilterPills';
import { cn } from '@/lib/cn';
import { isFilterEmpty, type TestCaseFilterValue } from './hooks/useTestCaseFilter';

/**
 * The tree's filter controls.
 *
 * Free text and Search stay visible unconditionally — that is the common case
 * and it should never cost a disclosure click. Below it sit two peer sections,
 * Basic and Advanced, each with its own collapse and its own count of how many
 * groups are narrowing, so a collapsed filter can never be a forgotten one.
 *
 * Nothing here fetches. Edits mutate the draft; the parent runs the query only
 * when Search is pressed, so pills can be adjusted freely without hammering
 * the API and the result set never shifts under the user mid-thought.
 */
export default function TestCaseFilterPanel({
  projectId,
  draft,
  onDraftChange,
  onApply,
  onClear,
  isApplied,
  loading,
  loadedCount,
  total,
  renderedCount,
  error,
  capped,
}: {
  projectId: number;
  draft: TestCaseFilterValue;
  onDraftChange: (next: TestCaseFilterValue) => void;
  onApply: () => void;
  onClear: () => void;
  isApplied: boolean;
  loading: boolean;
  loadedCount: number;
  total: number;
  /** How many results the tree can actually show — see the suite-scope note below. */
  renderedCount: number;
  error: string;
  capped: boolean;
}) {
  const [advancedExpanded, setAdvancedExpanded] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [metadataKeys, setMetadataKeys] = useState<MetadataKeySuggestion[]>([]);
  const [metaKeyDraft, setMetaKeyDraft] = useState('');
  const [metaValueDraft, setMetaValueDraft] = useState('');

  // Only needed once the advanced filters are on screen.
  useEffect(() => {
    if (!advancedExpanded || tags.length > 0) return;
    void Promise.all([
      tagsApi.listByProject(projectId).then((r) => r.data).catch(() => []),
      testCasesApi.getMetadataKeys(projectId).then((r) => r.data).catch(() => []),
    ]).then(([tagsData, metadataData]) => {
      setTags(tagsData || []);
      setMetadataKeys(metadataData || []);
    });
  }, [advancedExpanded, projectId, tags.length]);

  const pillsValue: FilterPillsValue = {
    status: draft.status,
    priority: draft.priority,
    coverage: draft.coverage,
  };

  const selectedTagIds = useMemo(
    () => tags.filter((t) => draft.tags.includes(t.name)).map((t) => t.id),
    [tags, draft.tags],
  );

  // Only tags and metadata — FilterPills reports its own three groups in its own
  // header, and counting them twice would overstate what is narrowing.
  // Counts filters applied, not values within them: three tags is still one filter.
  const advancedCount = (draft.tags.length ? 1 : 0) + (draft.metadata.length ? 1 : 0);

  const valueSuggestions =
    metadataKeys.find((m) => m.key.toLowerCase() === metaKeyDraft.trim().toLowerCase())?.values ?? [];

  const addMetadataFilter = () => {
    const key = metaKeyDraft.trim();
    const value = metaValueDraft.trim();
    if (!key || !value) return;
    if (draft.metadata.some((m) => m.key === key && m.value === value)) return;
    onDraftChange({ ...draft, metadata: [...draft.metadata, { key, value }] });
    setMetaKeyDraft('');
    setMetaValueDraft('');
  };

  // Always available: with nothing selected this loads the whole project.
  const showsEverything = isFilterEmpty(draft);

  return (
    <div className="border-b border-[var(--border)]">
      {/* Free text + submit — always available */}
      <div className="flex items-center gap-2 px-2 py-1.5">
        <div className="relative flex-1">
          <svg
            className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted-foreground)] pointer-events-none"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search test cases…"
            value={draft.q}
            onChange={(e) => onDraftChange({ ...draft, q: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onApply();
            }}
            className="w-full pl-7 pr-2 py-1 text-sm bg-[var(--surface-200)] border border-[var(--border)] rounded-md text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
          />
        </div>
        <Button
          size="sm"
          variant="cta"
          onClick={onApply}
          disabled={loading}
          title={showsEverything ? 'Load every test case in this project' : undefined}
        >
          Search
        </Button>
        {isApplied && (
          <Button size="sm" variant="outline" onClick={onClear} disabled={loading}>
            Clear
          </Button>
        )}
      </div>

      {/* Basic Filter — status / priority / coverage. A sibling of Advanced, not
          nested inside it: FilterPills brings its own collapse and header count,
          and burying one disclosure inside another hides it twice over. */}
      {/* px-2 matches the Advanced toggle below, so the two chevrons line up. */}
      <FilterPills
        insetClass="px-2"
        value={pillsValue}
        onChange={(next) => onDraftChange({ ...draft, ...next })}
      />

      {/* Advanced filters — tags and metadata */}
      <button
        type="button"
        onClick={() => setAdvancedExpanded((v) => !v)}
        aria-expanded={advancedExpanded}
        className="flex w-full items-center gap-1.5 px-2 py-2 text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
      >
        <svg
          className={cn('h-3 w-3 transition-transform', advancedExpanded && 'rotate-90')}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        <span>Advanced Filter</span>
        {advancedCount > 0 && (
          <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] text-[var(--accent-foreground)]">
            {advancedCount} active filter{advancedCount === 1 ? '' : 's'}
          </span>
        )}
      </button>

      {advancedExpanded && (
        <div className="flex flex-col gap-3 px-2 pb-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <label className="text-[var(--caption)] font-semibold text-[var(--ink)]">Tags</label>
              <HelpPopover label="a tag">
                Labels on a test case — for example <em>delivery flow</em>, <em>pickup flow</em> or{' '}
                <em>external integration</em>.
              </HelpPopover>
            </div>
            {/* No onCreate: a tag invented here would match nothing by definition. */}
            <TagSelector
              allTags={tags}
              selectedIds={selectedTagIds}
              onSelect={(id) => {
                const name = tags.find((t) => t.id === id)?.name;
                if (name) onDraftChange({ ...draft, tags: [...draft.tags, name] });
              }}
              onDeselect={(id) => {
                const name = tags.find((t) => t.id === id)?.name;
                if (name) onDraftChange({ ...draft, tags: draft.tags.filter((t) => t !== name) });
              }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <label className="text-[var(--caption)] font-semibold text-[var(--ink)]">Metadata</label>
              <HelpPopover label="metadata">
                Key/value strings, imported from Cucumber tags. You can see a test case&apos;s metadata at
                the bottom of its detail screen.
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

            {draft.metadata.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {draft.metadata.map((meta, idx) => (
                  <div
                    key={`${meta.key}:${meta.value}:${idx}`}
                    className="flex items-center gap-1 bg-[var(--surface-300)] rounded px-1.5 py-0.5"
                  >
                    <span className="text-xs text-[var(--foreground)]">
                      {meta.key}: {meta.value}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${meta.key}: ${meta.value}`}
                      onClick={() =>
                        onDraftChange({ ...draft, metadata: draft.metadata.filter((_, i) => i !== idx) })
                      }
                      className="text-[var(--muted-foreground)] hover:text-[var(--destructive)]"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Status line */}
      {loading && (
        <p className="flex items-center gap-2 px-2 pb-1.5 text-xs text-[var(--muted-foreground)]">
          <Spinner className="w-3 h-3" />
          {total > 0 ? `Loading ${loadedCount} of ${total}…` : 'Searching…'}
        </p>
      )}

      {!loading && error && (
        <p className="px-2 pb-1.5 text-xs text-[var(--destructive)]">{error}</p>
      )}

      {!loading && !error && isApplied && (
        <p className="px-2 pb-1.5 text-xs text-[var(--muted-foreground)]">
          {renderedCount} result{renderedCount === 1 ? '' : 's'}
          {/* Search is project-wide but the tree is scoped to one suite, so matches
              living elsewhere have no node to render under. Say so rather than
              letting the count silently disagree with what is on screen. */}
          {total > renderedCount && (
            <> in this suite · {total - renderedCount} in other suites</>
          )}
          {capped && <> — showing the first {loadedCount}; add a filter to narrow this</>}
        </p>
      )}
    </div>
  );
}
