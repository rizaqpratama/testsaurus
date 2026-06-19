'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Folder, TestCase } from '@/types';

interface Props {
  folders: Folder[];
  testCases: TestCase[];
  selected: number[];
  excludedIds?: number[];
  onChange: (ids: number[]) => void;
}

function buildTree(folders: Folder[]): Folder[] {
  const map = new Map<number, Folder & { children: Folder[] }>();
  folders.forEach((f) => map.set(f.id, { ...f, children: [] }));
  const roots: Folder[] = [];
  map.forEach((f) => {
    if (f.parentId && map.has(f.parentId)) {
      map.get(f.parentId)!.children.push(f);
    } else {
      roots.push(f);
    }
  });
  return roots;
}

interface FolderGroupProps {
  folder: Folder & { children?: Folder[] };
  testCases: TestCase[];
  allTestCases: TestCase[];
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleFolder: (ids: number[]) => void;
  depth: number;
}

function FolderGroup({
  folder,
  testCases,
  allTestCases,
  selected,
  onToggle,
  onToggleFolder,
  depth,
}: FolderGroupProps) {
  const [expanded, setExpanded] = useState(true);
  const folderTcs = testCases.filter((tc) => tc.folderId === folder.id);
  const folderIds = folderTcs.map((tc) => tc.id);
  const allChecked = folderIds.length > 0 && folderIds.every((id) => selected.has(id));
  const someChecked = folderIds.some((id) => selected.has(id));

  if (folderTcs.length === 0 && (!folder.children || folder.children.length === 0)) {
    return null;
  }

  return (
    <div>
      <div
        className="flex items-center gap-2 rounded px-2 py-1.5 transition-colors hover:bg-[var(--canvas-soft)] cursor-pointer"
        style={{ paddingLeft: `${8 + depth * 16}px` }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          data-testid={`testcase-selector-folder-${folder.id}-toggle`}
          aria-label={expanded ? 'Collapse folder' : 'Expand folder'}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`transition-transform ${expanded ? 'rotate-90' : ''}`}
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
        {folderIds.length > 0 && (
          <input
            type="checkbox"
            className="rounded border-[var(--hairline)]"
            checked={allChecked}
            ref={(el) => { if (el) el.indeterminate = someChecked && !allChecked; }}
            onChange={() => onToggleFolder(folderIds)}
            data-testid={`testcase-selector-folder-${folder.id}-checkbox`}
            aria-label={`Select all in folder ${folder.name}`}
          />
        )}
        <span className="flex-1 select-none text-sm font-medium text-[var(--ink)]" onClick={() => setExpanded((v) => !v)}>
          {folder.name}
        </span>
        {folderIds.length > 0 && (
          <span className="text-xs text-[var(--muted-foreground)]">{folderIds.filter((id) => selected.has(id)).length}/{folderIds.length}</span>
        )}
      </div>

      {expanded && (
        <div>
          {folderTcs.map((tc) => (
            <label
              key={tc.id}
                className="flex cursor-pointer items-center gap-2 rounded py-1 transition-colors hover:bg-[var(--canvas-soft)]"
              style={{ paddingLeft: `${32 + depth * 16}px`, paddingRight: '8px' }}
            >
              <input
                type="checkbox"
                className="rounded border-[var(--hairline)]"
                checked={selected.has(tc.id)}
                onChange={() => onToggle(tc.id)}
                data-testid={`testcase-selector-tc-${tc.id}`}
              />
              <span className="font-mono text-xs text-[var(--muted-foreground)]">{tc.refId}</span>
              <span className="truncate text-sm text-[var(--ink)]">{tc.title}</span>
            </label>
          ))}
          {(folder.children || []).map((child) => (
            <FolderGroup
              key={child.id}
              folder={child as Folder & { children?: Folder[] }}
              testCases={allTestCases}
              allTestCases={allTestCases}
              selected={selected}
              onToggle={onToggle}
              onToggleFolder={onToggleFolder}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function TestCaseSelector({ folders, testCases, selected, excludedIds, onChange }: Props) {
  const [nameQuery, setNameQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [tagFilters, setTagFilters] = useState<string[]>([]);
  const [tagQuery, setTagQuery] = useState('');
  const [tagOpen, setTagOpen] = useState(false);
  const tagContainerRef = useRef<HTMLDivElement>(null);
  const tagInputRef = useRef<HTMLInputElement>(null);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const tree = useMemo(() => buildTree(folders), [folders]);
  const folderNameById = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);

  const visibleTestCases = useMemo(
    () => testCases.filter((tc) => !excludedIds?.includes(tc.id)),
    [testCases, excludedIds]
  );

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    visibleTestCases.forEach((tc) => tc.tags?.forEach((tag) => set.add(tag.name)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [visibleTestCases]);

  const filteredTagOptions = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    return availableTags.filter((tag) => {
      if (q && !tag.toLowerCase().includes(q)) return false;
      return !tagFilters.includes(tag);
    });
  }, [availableTags, tagFilters, tagQuery]);

  useEffect(() => {
    if (!tagOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (tagContainerRef.current && !tagContainerRef.current.contains(e.target as Node)) {
        setTagOpen(false);
        setTagQuery('');
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [tagOpen]);

  const filteredTestCases = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    const folderId = folderFilter === 'all' ? null : Number(folderFilter);

    return visibleTestCases.filter((tc) => {
      if (folderId !== null && tc.folderId !== folderId) return false;

      if (q) {
        const title = tc.title.toLowerCase();
        const refId = (tc.refId ?? '').toLowerCase();
        const folderName = (tc.folderId ? folderNameById.get(tc.folderId) : '')?.toLowerCase() ?? '';
        if (!title.includes(q) && !refId.includes(q) && !folderName.includes(q)) return false;
      }

      if (tagFilters.length > 0) {
        const tcTags = new Set((tc.tags ?? []).map((t) => t.name));
        if (!tagFilters.every((tag) => tcTags.has(tag))) return false;
      }

      return true;
    });
  }, [visibleTestCases, nameQuery, folderFilter, tagFilters, folderNameById]);

  const handleToggle = (id: number) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(Array.from(next));
  };

  const handleToggleFolder = (ids: number[]) => {
    const allSelected = ids.every((id) => selectedSet.has(id));
    const next = new Set(selectedSet);
    ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
    onChange(Array.from(next));
  };

  const handleSelectAll = () => {
    const visibleIds = filteredTestCases.map((tc) => tc.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));
    const next = new Set(selectedSet);

    if (allVisibleSelected) {
      visibleIds.forEach((id) => next.delete(id));
    } else {
      visibleIds.forEach((id) => next.add(id));
    }
    onChange(Array.from(next));
  };

  const selectedVisibleCount = filteredTestCases.filter((tc) => selectedSet.has(tc.id)).length;

  return (
    <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="space-y-2 border-b border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <input
            type="text"
            value={nameQuery}
            onChange={(e) => setNameQuery(e.target.value)}
            placeholder="Filter by test name, ref, or folder…"
            className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:ring-1 focus:ring-[var(--ring)]"
            data-testid="testcase-selector-name-filter"
          />
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--ring)]"
            data-testid="testcase-selector-folder-filter"
          >
            <option value="all">All folders</option>
            {folders.map((f) => (
              <option key={f.id} value={String(f.id)}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-start">
          <div ref={tagContainerRef} className="relative">
            <div
              className="flex min-h-[38px] cursor-text flex-wrap gap-1.5 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2 py-1.5 focus-within:ring-1 focus-within:ring-[var(--ring)]"
              onClick={() => {
                setTagOpen(true);
                tagInputRef.current?.focus();
              }}
            >
              {tagFilters.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-xs text-[var(--primary)]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTagFilters((prev) => prev.filter((t) => t !== tag));
                    }}
                    className="leading-none hover:opacity-70"
                    data-testid={`testcase-selector-tag-remove-${tag}`}
                    aria-label={`Remove tag filter ${tag}`}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                ref={tagInputRef}
                type="text"
                value={tagQuery}
                onChange={(e) => {
                  setTagQuery(e.target.value);
                  setTagOpen(true);
                }}
                onFocus={() => setTagOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' && tagQuery.length === 0 && tagFilters.length > 0) {
                    setTagFilters((prev) => prev.slice(0, -1));
                  }
                  if (e.key === 'Escape') {
                    setTagOpen(false);
                    setTagQuery('');
                  }
                }}
                placeholder={tagFilters.length === 0 ? 'Filter by tags…' : ''}
                className="min-w-24 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted-foreground)]"
              />
            </div>

            {tagOpen && (
              <div className="absolute left-0 top-full z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-lg">
                {filteredTagOptions.length > 0 ? (
                  filteredTagOptions.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setTagFilters((prev) => [...prev, tag]);
                        setTagQuery('');
                        tagInputRef.current?.focus();
                      }}
                      className="w-full px-3 py-2 text-left text-sm text-[var(--ink)] transition-colors hover:bg-[var(--canvas-soft)]"
                    >
                      {tag}
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-2 text-sm text-[var(--muted-foreground)]">No matching tags</p>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setNameQuery('');
              setFolderFilter('all');
              setTagFilters([]);
              setTagQuery('');
              setTagOpen(false);
            }}
            className="text-xs text-[var(--primary)] hover:underline"
            data-testid="testcase-selector-clear-filters"
          >
            Clear filters
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2">
        <span className="text-sm font-medium text-[var(--ink)]">Test Cases</span>
        <button
          type="button"
          onClick={handleSelectAll}
          className="text-xs text-[var(--primary)] hover:underline"
          data-testid="testcase-selector-toggle-visible"
        >
          {selectedVisibleCount === filteredTestCases.length && filteredTestCases.length > 0
            ? 'Deselect visible'
            : 'Select visible'}
        </button>
      </div>

      {filteredTestCases.length === 0 ? (
        <div className="p-4 text-center text-sm text-[var(--muted-foreground)]">
          No test cases match the current filters.
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto p-1">
          {tree.map((folder) => (
            <FolderGroup
              key={folder.id}
              folder={folder as Folder & { children?: Folder[] }}
              testCases={filteredTestCases}
              allTestCases={filteredTestCases}
              selected={selectedSet}
              onToggle={handleToggle}
              onToggleFolder={handleToggleFolder}
              depth={0}
            />
          ))}
        </div>
      )}

      <div className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
        {selected.length} selected · {selectedVisibleCount} of {filteredTestCases.length} visible
      </div>
    </div>
  );
}
