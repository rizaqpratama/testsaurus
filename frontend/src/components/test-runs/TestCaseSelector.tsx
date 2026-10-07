'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Folder, TestCase } from '@/types';
import { buildDescendantFolderIdMap } from '@/lib/folder-counts';
import { compileScenarioOutline } from '@/lib/gherkin';
import type { CompiledScenario } from '@/lib/gherkin';
import {
  TREE_COLLAPSE_THRESHOLD,
  TREE_ROW_HEIGHT,
  buildFolderTree,
  collectExpandableFolderIds,
  flattenTestCaseTreeRows,
} from '@/lib/test-case-tree-rows';
import VirtualizedScrollList from '@/components/ui/VirtualizedScrollList';

interface Props {
  folders: Folder[];
  testCases: TestCase[];
  selected: number[];
  excludedIds?: number[];
  onChange: (ids: number[]) => void;
  outlineSelections?: Record<number, number[]>;
  onOutlineSelectionsChange?: (selections: Record<number, number[]>) => void;
  showOutlineRows?: boolean;
  loadStatus?: {
    loading?: boolean;
    loaded: number;
    total: number;
    complete: boolean;
  };
  embedded?: boolean;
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
  embedded = false,
}: Props) {
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const tree = useMemo(() => buildFolderTree(folders), [folders]);
  const descendantFolderIds = useMemo(() => buildDescendantFolderIdMap(folders), [folders]);
  const visibleTestCases = useMemo(
    () => testCases.filter((testCase) => !excludedIds?.includes(testCase.id)),
    [testCases, excludedIds],
  );
  const outlineRowsById = useMemo(() => {
    if (!showOutlineRows && !onOutlineSelectionsChange) {
      return new Map<number, CompiledScenario[]>();
    }
    const entries = visibleTestCases.flatMap((testCase) => {
      const rows = compileScenarioOutline(testCase.content ?? '') ?? [];
      return rows.length ? [[testCase.id, rows] as const] : [];
    });
    return new Map<number, CompiledScenario[]>(entries);
  }, [onOutlineSelectionsChange, showOutlineRows, visibleTestCases]);
  const folderIdsWithCases = useMemo(() => {
    const ids = new Set<number>();
    visibleTestCases.forEach((testCase) => {
      if (testCase.folderId != null) ids.add(testCase.folderId);
    });
    return ids;
  }, [visibleTestCases]);
  const rowSelectionEnabled = Boolean(onOutlineSelectionsChange);

  const [expandedFolders, setExpandedFolders] = useState<Set<number>>(new Set());
  const [expandedOutlineCases, setExpandedOutlineCases] = useState<Set<number>>(new Set());
  const collapseInitializedForCount = useRef<number | null>(null);

  useEffect(() => {
    const count = visibleTestCases.length;
    if (count === 0) return;
    if (collapseInitializedForCount.current === count) return;

    if (count > TREE_COLLAPSE_THRESHOLD) {
      setExpandedFolders(new Set());
    } else {
      setExpandedFolders(new Set(collectExpandableFolderIds(tree, folderIdsWithCases)));
    }
    collapseInitializedForCount.current = count;
  }, [folderIdsWithCases, tree, visibleTestCases.length]);

  const rows = useMemo(
    () => flattenTestCaseTreeRows({
      tree,
      testCases: visibleTestCases,
      folderIdsWithCases,
      expandedFolders,
      expandedOutlineCases,
      outlineRowsById,
      descendantFolderIds,
    }),
    [
      descendantFolderIds,
      expandedFolders,
      expandedOutlineCases,
      folderIdsWithCases,
      outlineRowsById,
      tree,
      visibleTestCases,
    ],
  );

  const updateOutlineSelections = (testCaseId: number, rowIndexes: number[] | null) => {
    if (!onOutlineSelectionsChange) return;
    const next = { ...(outlineSelections ?? {}) };
    if (rowIndexes === null) delete next[testCaseId];
    else next[testCaseId] = [...rowIndexes].sort((a, b) => a - b);
    onOutlineSelectionsChange(next);
  };

  const handleToggle = (id: number) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(Array.from(next));
  };

  const handleToggleTestCase = (testCase: TestCase) => {
    const outlineRows = outlineRowsById.get(testCase.id) ?? [];
    const current = selectedSet.has(testCase.id)
      ? outlineSelections?.[testCase.id] ?? outlineRows.map((row) => row.outlineIdx)
      : [];
    const allSelected = outlineRows.length > 0 && current.length === outlineRows.length;
    const nextSelected = new Set(selectedSet);
    if (allSelected) {
      nextSelected.delete(testCase.id);
      updateOutlineSelections(testCase.id, null);
    } else {
      nextSelected.add(testCase.id);
      updateOutlineSelections(testCase.id, outlineRows.map((row) => row.outlineIdx));
    }
    onChange(Array.from(nextSelected));
  };

  const handleToggleOutlineRow = (testCase: TestCase, outlineIdx: number) => {
    const outlineRows = outlineRowsById.get(testCase.id) ?? [];
    const current = new Set(selectedSet.has(testCase.id)
      ? outlineSelections?.[testCase.id] ?? outlineRows.map((row) => row.outlineIdx)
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
        const outlineRows = outlineRowsById.get(id);
        if (!outlineRows?.length) return;
        if (allSelected) delete nextOutlines[id];
        else nextOutlines[id] = outlineRows.map((row) => row.outlineIdx);
      });
      onOutlineSelectionsChange(nextOutlines);
    }
    onChange(Array.from(next));
  };

  const handleSelectAll = () => {
    const visibleIds = visibleTestCases.map((testCase) => testCase.id);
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
        const outlineRows = outlineRowsById.get(id);
        if (!outlineRows?.length) return;
        if (allVisibleSelected) delete nextOutlines[id];
        else nextOutlines[id] = outlineRows.map((row) => row.outlineIdx);
      });
      onOutlineSelectionsChange(nextOutlines);
    }
    onChange(Array.from(next));
  };

  const toggleFolderExpanded = (folderId: number) => {
    setExpandedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const toggleOutlineExpanded = (testCaseId: number) => {
    setExpandedOutlineCases((current) => {
      const next = new Set(current);
      if (next.has(testCaseId)) next.delete(testCaseId);
      else next.add(testCaseId);
      return next;
    });
  };

  const selectedVisibleCount = visibleTestCases.filter((testCase) => selectedSet.has(testCase.id)).length;

  const renderRow = (index: number, style: CSSProperties) => {
    const row = rows[index];
    if (row.type === 'folder') {
      const allChecked = row.caseIds.length > 0 && row.caseIds.every((id) => selectedSet.has(id));
      const someChecked = row.caseIds.some((id) => selectedSet.has(id));
      const expanded = expandedFolders.has(row.folderId);

      return (
        <div
          className="flex h-full items-center gap-2 rounded px-2 transition-colors hover:bg-[var(--canvas-soft)]"
          style={{ ...style, paddingLeft: `${8 + row.depth * 16}px` }}
        >
          <button
            type="button"
            onClick={() => toggleFolderExpanded(row.folderId)}
            className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            data-testid={`testcase-selector-folder-${row.folderId}-toggle`}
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
          {row.caseIds.length > 0 && (
            <input
              type="checkbox"
              className="rounded border-[var(--hairline)]"
              checked={allChecked}
              ref={(element) => { if (element) element.indeterminate = someChecked && !allChecked; }}
              onChange={() => handleToggleFolder(row.caseIds)}
              data-testid={`testcase-selector-folder-${row.folderId}-checkbox`}
              aria-label={`Select all in folder ${row.folderName}`}
            />
          )}
          <span
            className="flex-1 cursor-pointer select-none text-sm font-medium text-[var(--ink)]"
            onClick={() => toggleFolderExpanded(row.folderId)}
          >
            {row.folderName}
          </span>
          {row.caseIds.length > 0 && (
            <span className="text-xs text-[var(--muted-foreground)]">
              {row.caseIds.filter((id) => selectedSet.has(id)).length}/{row.caseIds.length}
            </span>
          )}
        </div>
      );
    }

    if (row.type === 'case') {
      const outlineRows = outlineRowsById.get(row.testCase.id) ?? [];
      const selectedRows = outlineRows.length
        ? selectedSet.has(row.testCase.id)
          ? outlineSelections?.[row.testCase.id] ?? outlineRows.map((outlineRow) => outlineRow.outlineIdx)
          : []
        : [];
      const allRowsSelected = outlineRows.length > 0 && selectedRows.length === outlineRows.length;
      const someRowsSelected = selectedRows.length > 0 && !allRowsSelected;

      return (
        <div
          className="flex h-full items-center gap-2 rounded py-1 transition-colors hover:bg-[var(--canvas-soft)]"
          style={{ ...style, paddingLeft: `${32 + row.depth * 16}px`, paddingRight: '8px' }}
        >
          {outlineRows.length > 0 && (
            <button
              type="button"
              onClick={() => toggleOutlineExpanded(row.testCase.id)}
              className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              aria-label={`${row.outlineExpanded ? 'Collapse' : 'Expand'} rows for ${row.testCase.refId}`}
              data-testid={`testcase-selector-outline-${row.testCase.id}-toggle`}
            >
              <span className={`inline-block transition-transform ${row.outlineExpanded ? 'rotate-90' : ''}`}>›</span>
            </button>
          )}
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="rounded border-[var(--hairline)]"
              checked={outlineRows.length && rowSelectionEnabled ? allRowsSelected : selectedSet.has(row.testCase.id)}
              ref={(element) => { if (element) element.indeterminate = rowSelectionEnabled && someRowsSelected; }}
              onChange={() => (
                outlineRows.length && rowSelectionEnabled
                  ? handleToggleTestCase(row.testCase)
                  : handleToggle(row.testCase.id)
              )}
              data-testid={`testcase-selector-tc-${row.testCase.id}`}
            />
            <span className="font-mono text-xs text-[var(--muted-foreground)]">{row.testCase.refId}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-[var(--ink)]">{row.testCase.title}</span>
            {outlineRows.length > 0 && (
              <span className="shrink-0 text-xs text-[var(--muted-foreground)]">
                {selectedRows.length}/{outlineRows.length} rows
              </span>
            )}
          </label>
        </div>
      );
    }

    return (
      <label
        className="flex h-full cursor-pointer items-center gap-2 rounded py-1 pr-2 hover:bg-[var(--canvas-soft)]"
        style={{ ...style, paddingLeft: `${64 + row.depth * 16}px` }}
        data-testid={`testcase-selector-outline-${row.testCase.id}-rows`}
      >
        <input
          type="checkbox"
          checked={(outlineSelections?.[row.testCase.id] ?? (
            selectedSet.has(row.testCase.id)
              ? (outlineRowsById.get(row.testCase.id) ?? []).map((outlineRow) => outlineRow.outlineIdx)
              : []
          )).includes(row.outlineRow.outlineIdx)}
          onChange={() => handleToggleOutlineRow(row.testCase, row.outlineRow.outlineIdx)}
          disabled={!rowSelectionEnabled}
          data-testid={`testcase-selector-row-${row.testCase.id}-${row.outlineRow.outlineIdx}`}
        />
        <span className="font-mono text-xs text-[var(--muted-foreground)]">
          {row.testCase.refId}#{row.outlineRow.outlineIdx}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-[var(--ink)]">{row.outlineRow.title}</span>
        <span className="hidden max-w-52 truncate text-xs text-[var(--muted-foreground)] sm:inline">
          {Object.entries(row.outlineRow.rowData).slice(0, 3).map(([key, value]) => `${key}=${value}`).join(', ')}
        </span>
      </label>
    );
  };

  return (
    <div className={embedded
      ? 'overflow-hidden bg-[var(--surface-card)]'
      : 'overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]'}>
      <div className="flex items-center justify-between border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2">
        <span className="text-sm font-medium text-[var(--ink)]">Test Cases</span>
        <button
          type="button"
          onClick={handleSelectAll}
          className="text-xs text-[var(--primary)] hover:underline"
          data-testid="testcase-selector-toggle-visible"
        >
          {selectedVisibleCount === visibleTestCases.length && visibleTestCases.length > 0
            ? 'Deselect visible'
            : 'Select visible'}
        </button>
      </div>

      {loadStatus?.loading ? (
        <div className="p-4 text-center text-sm text-[var(--muted-foreground)]">Loading test cases…</div>
      ) : visibleTestCases.length === 0 ? (
        <div className="p-4 text-center text-sm text-[var(--muted-foreground)]">
          No test cases match the current filters.
        </div>
      ) : (
        <VirtualizedScrollList
          count={rows.length}
          estimateSize={TREE_ROW_HEIGHT}
          className="max-h-80 overflow-y-auto p-1"
          testId="testcase-selector-virtual-list-container"
          virtualListTestId="testcase-selector-virtual-list"
          getItemKey={(index) => rows[index].key}
          renderRow={renderRow}
        />
      )}

      {loadStatus && !loadStatus.loading && !loadStatus.complete && (
        <div className="border-t border-[var(--hairline)] bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
          {loadStatus.loaded === 0 && loadStatus.total === 0
            ? 'Failed to load test cases. Some cases may be missing from this picker.'
            : `Loaded ${loadStatus.loaded} of ${loadStatus.total} project test cases. Some cases may be missing from this picker.`}
        </div>
      )}

      <div className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
        {selected.length} selected · {selectedVisibleCount} of {visibleTestCases.length} visible
        {loadStatus && !loadStatus.loading ? ` · ${loadStatus.loaded} of ${loadStatus.total} loaded` : ''}
      </div>
    </div>
  );
}
