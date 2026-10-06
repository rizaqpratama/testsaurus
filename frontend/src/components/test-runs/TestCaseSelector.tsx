'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Folder, PlanRoutingIndex, TestCase } from '@/types';
import { planRoutesForCase } from '@/types';
import { buildDescendantFolderIdMap, buildFolderPathLabels } from '@/lib/folder-counts';
import { compileScenarioOutline } from '@/lib/gherkin';
import type { CompiledScenario } from '@/lib/gherkin';

interface Props {
  folders: Folder[];
  testCases: TestCase[];
  selected: number[];
  excludedIds?: number[];
  onChange: (ids: number[]) => void;
  /** Enables nested Scenario Outline row selection for automated execution scope. */
  outlineSelections?: Record<number, number[]>;
  onOutlineSelectionsChange?: (selections: Record<number, number[]>) => void;
  /** Shows nested outline rows even when row membership is read-only. */
  showOutlineRows?: boolean;
  /** When set, the picker shows how many project cases were loaded vs the reported total. */
  loadStatus?: {
    loading?: boolean;
    loaded: number;
    total: number;
    complete: boolean;
  };
  /** The explorer wrapper owns filtering when this legacy tree surface is reused. */
  hideFilters?: boolean;
  /** Removes the standalone card shell when composed inside the explorer result card. */
  embedded?: boolean;
  planRoutingIndex?: PlanRoutingIndex | null;
}

function formatPlanRouteLabel(phase: string, name: string): string {
  return `${phase} · ${name}`;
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

/** True when this folder or any descendant has at least one filtered test case. */
function folderBranchHasVisibleCases(
  folder: Folder & { children?: Folder[] },
  folderIdsWithCases: Set<number>,
): boolean {
  if (folderIdsWithCases.has(folder.id)) return true;
  return (folder.children ?? []).some((child) =>
    folderBranchHasVisibleCases(child as Folder & { children?: Folder[] }, folderIdsWithCases),
  );
}

interface FolderGroupProps {
  folder: Folder & { children?: Folder[] };
  testCases: TestCase[];
  allTestCases: TestCase[];
  descendantFolderIds: Map<number, Set<number>>;
  folderIdsWithCases: Set<number>;
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleFolder: (ids: number[]) => void;
  depth: number;
  outlineRowsById: Map<number, CompiledScenario[]>;
  outlineSelections?: Record<number, number[]>;
  onToggleTestCase: (testCase: TestCase) => void;
  onToggleOutlineRow: (testCase: TestCase, outlineIdx: number) => void;
  rowSelectionEnabled: boolean;
  planRoutingIndex?: PlanRoutingIndex | null;
}

function FolderGroup({
  folder,
  testCases,
  allTestCases,
  descendantFolderIds,
  folderIdsWithCases,
  selected,
  onToggle,
  onToggleFolder,
  depth,
  outlineRowsById,
  outlineSelections,
  onToggleTestCase,
  onToggleOutlineRow,
  rowSelectionEnabled,
  planRoutingIndex,
}: FolderGroupProps) {
  const [expanded, setExpanded] = useState(true);
  const folderTcs = testCases.filter((tc) => tc.folderId === folder.id);
  const subtreeFolderIds = descendantFolderIds.get(folder.id) ?? new Set([folder.id]);
  const subtreeTestCases = allTestCases.filter(
    (tc) => tc.folderId != null && subtreeFolderIds.has(tc.folderId),
  );
  const folderIds = subtreeTestCases.map((tc) => tc.id);
  const allChecked = folderIds.length > 0 && folderIds.every((id) => selected.has(id));
  const someChecked = folderIds.some((id) => selected.has(id));

  if (!folderBranchHasVisibleCases(folder, folderIdsWithCases)) {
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
          {folderTcs.map((tc) => {
            const outlineRows = outlineRowsById.get(tc.id) ?? [];
            const selectedRows = outlineRows.length
              ? selected.has(tc.id)
                ? outlineSelections?.[tc.id] ?? outlineRows.map((row) => row.outlineIdx)
                : []
              : [];
            const allRowsSelected = outlineRows.length > 0 && selectedRows.length === outlineRows.length;
            const someRowsSelected = selectedRows.length > 0 && !allRowsSelected;
            return (
              <TestCaseOption
                key={tc.id}
                testCase={tc}
                depth={depth}
                selected={selected.has(tc.id)}
                outlineRows={outlineRows}
                selectedRows={selectedRows}
                allRowsSelected={allRowsSelected}
                someRowsSelected={someRowsSelected}
                rowSelectionEnabled={rowSelectionEnabled}
                onToggle={() => outlineRows.length && rowSelectionEnabled ? onToggleTestCase(tc) : onToggle(tc.id)}
                onToggleRow={(outlineIdx) => onToggleOutlineRow(tc, outlineIdx)}
                planRoutingIndex={planRoutingIndex}
              />
            );
          })}
          {(folder.children || []).map((child) => (
            <FolderGroup
              key={child.id}
              folder={child as Folder & { children?: Folder[] }}
              testCases={testCases}
              allTestCases={allTestCases}
              descendantFolderIds={descendantFolderIds}
              folderIdsWithCases={folderIdsWithCases}
              selected={selected}
              onToggle={onToggle}
              onToggleFolder={onToggleFolder}
              depth={depth + 1}
              outlineRowsById={outlineRowsById}
              outlineSelections={outlineSelections}
              onToggleTestCase={onToggleTestCase}
              onToggleOutlineRow={onToggleOutlineRow}
              rowSelectionEnabled={rowSelectionEnabled}
              planRoutingIndex={planRoutingIndex}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TestCaseOption({
  testCase,
  depth,
  selected,
  outlineRows,
  selectedRows,
  allRowsSelected,
  someRowsSelected,
  rowSelectionEnabled,
  onToggle,
  onToggleRow,
  planRoutingIndex,
}: {
  testCase: TestCase;
  depth: number;
  selected: boolean;
  outlineRows: CompiledScenario[];
  selectedRows: number[];
  allRowsSelected: boolean;
  someRowsSelected: boolean;
  rowSelectionEnabled: boolean;
  onToggle: () => void;
  onToggleRow: (outlineIdx: number) => void;
  planRoutingIndex?: PlanRoutingIndex | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const routes = planRoutesForCase(planRoutingIndex, testCase);
  return (
    <div>
      <div
        className="flex items-center gap-2 rounded py-1 transition-colors hover:bg-[var(--canvas-soft)]"
        style={{ paddingLeft: `${32 + depth * 16}px`, paddingRight: '8px' }}
      >
        {outlineRows.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            aria-label={`${expanded ? 'Collapse' : 'Expand'} rows for ${testCase.refId}`}
            data-testid={`testcase-selector-outline-${testCase.id}-toggle`}
          >
            <span className={`inline-block transition-transform ${expanded ? 'rotate-90' : ''}`}>›</span>
          </button>
        )}
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className="rounded border-[var(--hairline)]"
            checked={outlineRows.length && rowSelectionEnabled ? allRowsSelected : selected}
            ref={(element) => { if (element) element.indeterminate = rowSelectionEnabled && someRowsSelected; }}
            onChange={onToggle}
            data-testid={`testcase-selector-tc-${testCase.id}`}
          />
          <span className="font-mono text-xs text-[var(--muted-foreground)]">{testCase.refId}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-[var(--ink)]">{testCase.title}</span>
          {planRoutingIndex?.previewable && (
            routes.length > 0 ? (
              <span className="flex shrink-0 flex-wrap justify-end gap-1">
                {routes.map((route) => (
                  <span
                    key={`${route.phase}-${route.name}`}
                    className="inline-flex rounded-full bg-[var(--surface-400)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]"
                    data-testid={`plan-route-badge-${testCase.id}-${route.phase}`}
                  >
                    {formatPlanRouteLabel(route.phase, route.name)}
                  </span>
                ))}
              </span>
            ) : (
              <span
                className="shrink-0 text-[10px] font-semibold text-[var(--muted-foreground)]"
                data-testid={`plan-route-unmatched-${testCase.id}`}
              >
                No job in this plan
              </span>
            )
          )}
          {outlineRows.length > 0 && (
            <span className="shrink-0 text-xs text-[var(--muted-foreground)]">{selectedRows.length}/{outlineRows.length} rows</span>
          )}
        </label>
      </div>
      {expanded && outlineRows.length > 0 && (
        <div className="space-y-0.5 pb-1" data-testid={`testcase-selector-outline-${testCase.id}-rows`}>
          {outlineRows.map((row) => (
            <label
              key={row.outlineIdx}
              className="flex cursor-pointer items-center gap-2 rounded py-1 pl-16 pr-2 hover:bg-[var(--canvas-soft)]"
              style={{ paddingLeft: `${64 + depth * 16}px` }}
            >
              <input
                type="checkbox"
                checked={selectedRows.includes(row.outlineIdx)}
                onChange={() => onToggleRow(row.outlineIdx)}
                disabled={!rowSelectionEnabled}
                data-testid={`testcase-selector-row-${testCase.id}-${row.outlineIdx}`}
              />
              <span className="font-mono text-xs text-[var(--muted-foreground)]">{testCase.refId}#{row.outlineIdx}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--ink)]">{row.title}</span>
              <span className="hidden max-w-52 truncate text-xs text-[var(--muted-foreground)] sm:inline">
                {Object.entries(row.rowData).slice(0, 3).map(([key, value]) => `${key}=${value}`).join(', ')}
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TestCaseSelector({
  folders,
  testCases,
  selected,
  excludedIds,
  onChange,
  outlineSelections,
  onOutlineSelectionsChange,
  showOutlineRows = false,
  loadStatus,
  hideFilters = false,
  embedded = false,
  planRoutingIndex = null,
}: Props) {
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
  const descendantFolderIds = useMemo(() => buildDescendantFolderIdMap(folders), [folders]);
  const folderPathLabels = useMemo(() => buildFolderPathLabels(folders), [folders]);
  const folderOptions = useMemo(
    () =>
      folders
        .map((folder) => ({
          id: folder.id,
          label: folderPathLabels.get(folder.id) ?? folder.name,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [folders, folderPathLabels],
  );

  const visibleTestCases = useMemo(
    () => testCases.filter((tc) => !excludedIds?.includes(tc.id)),
    [testCases, excludedIds]
  );
  const outlineRowsById = useMemo(() => {
    const entries = visibleTestCases.flatMap((testCase) => {
      const rows = compileScenarioOutline(testCase.content ?? '') ?? [];
      return rows.length ? [[testCase.id, rows] as const] : [];
    });
    return new Map<number, CompiledScenario[]>(entries);
  }, [visibleTestCases]);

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

    const allowedFolderIds =
      folderId !== null ? descendantFolderIds.get(folderId) ?? new Set([folderId]) : null;

    return visibleTestCases.filter((tc) => {
      if (allowedFolderIds && (tc.folderId == null || !allowedFolderIds.has(tc.folderId))) return false;

      if (q) {
        const title = tc.title.toLowerCase();
        const refId = (tc.refId ?? '').toLowerCase();
        const folderName = (tc.folderId ? folderNameById.get(tc.folderId) : '')?.toLowerCase() ?? '';
        const outlineRows = outlineRowsById.get(tc.id) ?? [];
        const outlineText = outlineRows.map((row) => `${tc.refId}#${row.outlineIdx} ${row.title} ${Object.values(row.rowData).join(' ')}`).join(' ').toLowerCase();
        if (!title.includes(q) && !refId.includes(q) && !folderName.includes(q) && !outlineText.includes(q)) return false;
      }

      if (tagFilters.length > 0) {
        const tcTags = new Set((tc.tags ?? []).map((t) => t.name));
        if (!tagFilters.every((tag) => tcTags.has(tag))) return false;
      }

      return true;
    });
  }, [visibleTestCases, nameQuery, folderFilter, tagFilters, folderNameById, descendantFolderIds, outlineRowsById]);

  const folderIdsWithCases = useMemo(() => {
    const ids = new Set<number>();
    filteredTestCases.forEach((tc) => {
      if (tc.folderId != null) ids.add(tc.folderId);
    });
    return ids;
  }, [filteredTestCases]);

  const handleToggle = (id: number) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(Array.from(next));
  };

  const updateOutlineSelections = (testCaseId: number, rowIndexes: number[] | null) => {
    if (!onOutlineSelectionsChange) return;
    const next = { ...(outlineSelections ?? {}) };
    if (rowIndexes === null) delete next[testCaseId];
    else next[testCaseId] = [...rowIndexes].sort((a, b) => a - b);
    onOutlineSelectionsChange(next);
  };

  const handleToggleTestCase = (testCase: TestCase) => {
    const rows = outlineRowsById.get(testCase.id) ?? [];
    const current = selectedSet.has(testCase.id)
      ? outlineSelections?.[testCase.id] ?? rows.map((row) => row.outlineIdx)
      : [];
    const allSelected = rows.length > 0 && current.length === rows.length;
    const nextSelected = new Set(selectedSet);
    if (allSelected) {
      nextSelected.delete(testCase.id);
      updateOutlineSelections(testCase.id, null);
    } else {
      nextSelected.add(testCase.id);
      updateOutlineSelections(testCase.id, rows.map((row) => row.outlineIdx));
    }
    onChange(Array.from(nextSelected));
  };

  const handleToggleOutlineRow = (testCase: TestCase, outlineIdx: number) => {
    const rows = outlineRowsById.get(testCase.id) ?? [];
    const current = new Set(selectedSet.has(testCase.id)
      ? outlineSelections?.[testCase.id] ?? rows.map((row) => row.outlineIdx)
      : []);
    if (current.has(outlineIdx)) current.delete(outlineIdx);
    else current.add(outlineIdx);
    const nextSelected = new Set(selectedSet);
    if (current.size) nextSelected.add(testCase.id);
    else nextSelected.delete(testCase.id);
    updateOutlineSelections(testCase.id, current.size ? Array.from(current) : null);
    onChange(Array.from(nextSelected));
  };

  const handleToggleFolder = (ids: number[]) => {
    const allSelected = ids.every((id) => selectedSet.has(id));
    const next = new Set(selectedSet);
    ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
    if (onOutlineSelectionsChange) {
      const nextOutlines = { ...(outlineSelections ?? {}) };
      ids.forEach((id) => {
        const rows = outlineRowsById.get(id);
        if (!rows?.length) return;
        if (allSelected) delete nextOutlines[id];
        else nextOutlines[id] = rows.map((row) => row.outlineIdx);
      });
      onOutlineSelectionsChange(nextOutlines);
    }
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
    if (onOutlineSelectionsChange) {
      const nextOutlines = { ...(outlineSelections ?? {}) };
      visibleIds.forEach((id) => {
        const rows = outlineRowsById.get(id);
        if (!rows?.length) return;
        if (allVisibleSelected) delete nextOutlines[id];
        else nextOutlines[id] = rows.map((row) => row.outlineIdx);
      });
      onOutlineSelectionsChange(nextOutlines);
    }
    onChange(Array.from(next));
  };

  const selectedVisibleCount = filteredTestCases.filter((tc) => selectedSet.has(tc.id)).length;

  return (
    <div className={embedded
      ? 'overflow-hidden bg-[var(--surface-card)]'
      : 'overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]'}>
      {!hideFilters && <div className="space-y-2 border-b border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-3">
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
            {folderOptions.map((folder) => (
              <option key={folder.id} value={String(folder.id)}>
                {folder.label}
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
      </div>}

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

      {loadStatus?.loading ? (
        <div className="p-4 text-center text-sm text-[var(--muted-foreground)]">Loading test cases…</div>
      ) : filteredTestCases.length === 0 ? (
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
              descendantFolderIds={descendantFolderIds}
              folderIdsWithCases={folderIdsWithCases}
              selected={selectedSet}
              onToggle={handleToggle}
              onToggleFolder={handleToggleFolder}
              depth={0}
              outlineRowsById={showOutlineRows || onOutlineSelectionsChange ? outlineRowsById : new Map()}
              outlineSelections={outlineSelections}
              onToggleTestCase={handleToggleTestCase}
              onToggleOutlineRow={handleToggleOutlineRow}
              rowSelectionEnabled={Boolean(onOutlineSelectionsChange)}
              planRoutingIndex={planRoutingIndex}
            />
          ))}
        </div>
      )}

      {loadStatus && !loadStatus.loading && !loadStatus.complete && (
        <div className="border-t border-[var(--hairline)] bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
          {loadStatus.loaded === 0 && loadStatus.total === 0
            ? 'Failed to load test cases. Some cases may be missing from this picker.'
            : `Loaded ${loadStatus.loaded} of ${loadStatus.total} project test cases. Some cases may be missing from this picker.`}
        </div>
      )}

      <div className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
        {selected.length} selected · {selectedVisibleCount} of {filteredTestCases.length} visible
        {loadStatus && !loadStatus.loading ? ` · ${loadStatus.loaded} of ${loadStatus.total} loaded` : ''}
      </div>
    </div>
  );
}
