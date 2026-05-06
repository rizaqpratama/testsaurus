'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Folder, TestCase } from '@/types';

interface Props {
  folders: Folder[];
  testCases: TestCase[];
  selected: number[];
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
        className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer"
        style={{ paddingLeft: `${8 + depth * 16}px` }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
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
            className="rounded border-gray-300 dark:border-gray-600"
            checked={allChecked}
            ref={(el) => { if (el) el.indeterminate = someChecked && !allChecked; }}
            onChange={() => onToggleFolder(folderIds)}
            data-testid={`testcase-selector-folder-${folder.id}-checkbox`}
            aria-label={`Select all in folder ${folder.name}`}
          />
        )}
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex-1 select-none" onClick={() => setExpanded((v) => !v)}>
          {folder.name}
        </span>
        {folderIds.length > 0 && (
          <span className="text-xs text-gray-400">{folderIds.filter((id) => selected.has(id)).length}/{folderIds.length}</span>
        )}
      </div>

      {expanded && (
        <div>
          {folderTcs.map((tc) => (
            <label
              key={tc.id}
              className="flex items-center gap-2 py-1 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded"
              style={{ paddingLeft: `${32 + depth * 16}px`, paddingRight: '8px' }}
            >
              <input
                type="checkbox"
                className="rounded border-gray-300 dark:border-gray-600"
                checked={selected.has(tc.id)}
                onChange={() => onToggle(tc.id)}
                data-testid={`testcase-selector-tc-${tc.id}`}
              />
              <span className="text-xs text-gray-400 font-mono">{tc.refId}</span>
              <span className="text-sm text-gray-700 dark:text-gray-300 truncate">{tc.title}</span>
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

export default function TestCaseSelector({ folders, testCases, selected, onChange }: Props) {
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

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    testCases.forEach((tc) => tc.tags?.forEach((tag) => set.add(tag.name)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [testCases]);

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

    return testCases.filter((tc) => {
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
  }, [testCases, nameQuery, folderFilter, tagFilters, folderNameById]);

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
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
      <div className="px-3 py-3 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <input
            type="text"
            value={nameQuery}
            onChange={(e) => setNameQuery(e.target.value)}
            placeholder="Filter by test name, ref, or folder…"
            className="w-full rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            data-testid="testcase-selector-name-filter"
          />
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="w-full rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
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
              className="flex flex-wrap gap-1.5 min-h-[38px] px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded bg-white dark:bg-gray-800 cursor-text focus-within:ring-1 focus-within:ring-indigo-500"
              onClick={() => {
                setTagOpen(true);
                tagInputRef.current?.focus();
              }}
            >
              {tagFilters.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300"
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
                className="flex-1 min-w-24 text-sm bg-transparent outline-none text-gray-700 dark:text-gray-300 placeholder:text-gray-400"
              />
            </div>

            {tagOpen && (
              <div className="absolute z-20 top-full left-0 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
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
                      className="w-full text-left px-3 py-2 text-sm text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      {tag}
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">No matching tags</p>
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
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
            data-testid="testcase-selector-clear-filters"
          >
            Clear filters
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Test Cases</span>
        <button
          type="button"
          onClick={handleSelectAll}
          className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
          data-testid="testcase-selector-toggle-visible"
        >
          {selectedVisibleCount === filteredTestCases.length && filteredTestCases.length > 0
            ? 'Deselect visible'
            : 'Select visible'}
        </button>
      </div>

      {filteredTestCases.length === 0 ? (
        <div className="p-4 text-sm text-gray-400 text-center">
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

      <div className="px-3 py-2 bg-gray-50 dark:bg-gray-700/50 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400">
        {selected.length} selected · {selectedVisibleCount} of {filteredTestCases.length} visible
      </div>
    </div>
  );
}
