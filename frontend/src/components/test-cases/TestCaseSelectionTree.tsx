'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Folder, TestCase } from '@/types';
import { buildDescendantFolderIdMap, rollUpFolderCounts } from '@/lib/folder-counts';
import { compileScenarioOutline } from '@/lib/gherkin';
import type { CompiledScenario } from '@/lib/gherkin';
import { useFolderTestCases } from './hooks/useFolderTestCases';
import type { TestCaseSort } from '@/lib/api/test-cases';
import {
  TREE_ROW_HEIGHT,
  buildFolderTree,
  collectExpandableFolderIds,
  flattenTestCaseTreeRows,
} from '@/lib/test-case-tree-rows';
import VirtualizedScrollList from '@/components/ui/VirtualizedScrollList';
import TestCaseRefTitle from '@/components/test-cases/TestCaseRefTitle';

interface Props {
  projectId: number;
  folders: Folder[];
  counts: Record<number, number>;
  sort: TestCaseSort;
  filteredTestCases: TestCase[] | null;
  selected: number[];
  /** Case membership for selection indicators; does not imply complete folder contents. */
  knownTestCases?: Array<Pick<TestCase, 'id' | 'folderId'> & Partial<Pick<TestCase, 'content'>>>;
  disabled?: boolean;
  caseAnnotations?: Record<number, string>;
  rowAnnotations?: Record<string, string>;
  excludedIds?: number[];
  onChange: (ids: number[]) => void;
  outlineSelections?: Record<number, number[]>;
  onOutlineSelectionsChange?: (selections: Record<number, number[]>) => void;
  showOutlineRows?: boolean;
  onLoadedCasesChange?: (cases: TestCase[]) => void;
}

function AssignmentAnnotation({ text }: { text?: string }) {
  if (!text) return null;
  return <span title={text} className="max-w-[5rem] shrink-0 truncate text-xs text-[var(--muted-foreground)] sm:max-w-[9rem]">
    <span className="sm:hidden">{text.replace(/^Assigned to /, '→ ')}</span>
    <span className="hidden sm:inline">{text}</span>
  </span>;
}

export default function TestCaseSelectionTree({
  projectId,
  folders,
  counts,
  sort,
  filteredTestCases,
  selected,
  knownTestCases,
  disabled = false,
  caseAnnotations,
  rowAnnotations,
  excludedIds,
  onChange,
  outlineSelections,
  onOutlineSelectionsChange,
  showOutlineRows = false,
  onLoadedCasesChange,
}: Props) {
  const { counts: liveCounts, loadedTests, loadingFolderIds, failedFolderIds, loadFolder, loadFolders } =
    useFolderTestCases(projectId, counts, sort);
  const loadedCases = useMemo(() => [...loadedTests.values()].flat(), [loadedTests]);
  const tree = useMemo(() => buildFolderTree(folders), [folders]);
  const folderIds = useMemo(() => new Set(folders.map((folder) => folder.id)), [folders]);
  const suiteLoadedCases = useMemo(
    () => loadedCases.filter((testCase) => testCase.folderId != null && folderIds.has(testCase.folderId)),
    [folderIds, loadedCases],
  );
  const availableCases = useMemo(() => {
    const byId = new Map(suiteLoadedCases.map((testCase) => [testCase.id, testCase]));
    filteredTestCases?.forEach((testCase) => byId.set(testCase.id, testCase));
    return [...byId.values()];
  }, [filteredTestCases, suiteLoadedCases]);
  const testCases = filteredTestCases ?? suiteLoadedCases;
  const filteredMode = filteredTestCases !== null;
  const directVisibleCounts = useMemo(() => {
    if (!filteredMode) return liveCounts;
    const result: Record<number, number> = {};
    testCases.forEach((testCase) => {
      if (testCase.folderId != null) result[testCase.folderId] = (result[testCase.folderId] ?? 0) + 1;
    });
    return result;
  }, [filteredMode, liveCounts, testCases]);
  const totalVisibleCounts = useMemo(
    () => rollUpFolderCounts(tree, directVisibleCounts),
    [directVisibleCounts, tree],
  );
  const [selectionError, setSelectionError] = useState('');
  useEffect(() => onLoadedCasesChange?.(availableCases), [availableCases, onLoadedCasesChange]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const descendantFolderIds = useMemo(() => buildDescendantFolderIdMap(folders), [folders]);
  const visibleTestCases = useMemo(
    () => testCases.filter((testCase) => !excludedIds?.includes(testCase.id)),
    [testCases, excludedIds],
  );
  const selectedFolderCounts = useMemo(() => {
    // Selection membership is independent of lazy browsing. In filtered mode,
    // only matching cases contribute; otherwise loaded metadata overrides seeds.
    const byId = new Map((filteredTestCases ?? knownTestCases ?? []).map((testCase) => [testCase.id, testCase]));
    if (!filteredMode) loadedCases.forEach((testCase) => byId.set(testCase.id, testCase));
    const excluded = new Set(excludedIds);
    const direct: Record<number, number> = {};
    byId.forEach((testCase) => {
      if (
        testCase.folderId == null || !folderIds.has(testCase.folderId) ||
        !selectedSet.has(testCase.id) || excluded.has(testCase.id)
      ) return;
      direct[testCase.folderId] = (direct[testCase.folderId] ?? 0) + 1;
    });
    return rollUpFolderCounts(tree, direct);
  }, [excludedIds, filteredMode, filteredTestCases, folderIds, knownTestCases, loadedCases, selectedSet, tree]);
  const partialCaseIds = useMemo(() => {
    const byId = new Map((filteredTestCases ?? knownTestCases ?? []).map((testCase) => [testCase.id, testCase]));
    availableCases.forEach((testCase) => byId.set(testCase.id, testCase));
    const partial = new Set<number>();
    for (const [id, rows] of Object.entries(outlineSelections ?? {})) {
      const testCase = byId.get(Number(id));
      const total = compileScenarioOutline(testCase?.content ?? '')?.length ?? 0;
      if ((!filteredMode || filteredTestCases?.some((entry) => entry.id === Number(id))) && selectedSet.has(Number(id)) && rows.length > 0 && rows.length < total) partial.add(Number(id));
    }
    return [...partial].map((id) => byId.get(id)!).filter(Boolean);
  }, [knownTestCases, availableCases, outlineSelections, selectedSet, filteredMode, filteredTestCases]);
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
    Object.entries(totalVisibleCounts).forEach(([id, count]) => {
      if (count > 0) ids.add(Number(id));
    });
    return ids;
  }, [totalVisibleCounts]);
  const rowSelectionEnabled = Boolean(onOutlineSelectionsChange);

  const isFullySelected = (testCase: Pick<TestCase, 'id'> & Partial<Pick<TestCase, 'content'>>) => {
    if (!selectedSet.has(testCase.id)) return false;
    const total = rowSelectionEnabled ? compileScenarioOutline(testCase.content ?? '')?.length ?? 0 : 0;
    return !total || !outlineSelections?.[testCase.id] || outlineSelections[testCase.id].length === total;
  };

  const [expandedFolders, setExpandedFolders] = useState<Set<number>>(new Set());
  const [expandedOutlineCases, setExpandedOutlineCases] = useState<Set<number>>(new Set());
  const expansionInitializedForFolders = useRef<string | null>(null);

  useEffect(() => {
    const key = folders.map((folder) => folder.id).join(',');
    if (!key || expansionInitializedForFolders.current === key) return;
    setExpandedFolders(new Set());
    expansionInitializedForFolders.current = key;
  }, [folders]);

  useEffect(() => {
    if (filteredMode) setExpandedFolders(new Set(collectExpandableFolderIds(tree, folderIdsWithCases)));
  }, [filteredMode, folderIdsWithCases, tree]);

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

  const handleToggleFolder = async (folderId: number) => {
    setSelectionError('');
    let selectableCases = visibleTestCases;
    let selectableIds = filteredMode
      ? visibleTestCases
          .filter((testCase) => testCase.folderId != null && (descendantFolderIds.get(folderId)?.has(testCase.folderId) ?? false))
          .map((testCase) => testCase.id)
      : [];
    if (!filteredMode) {
      const descendantIds = [...(descendantFolderIds.get(folderId) ?? new Set([folderId]))];
      const loaded = await loadFolders(descendantIds);
      const failedIds = descendantIds.filter((id) => !loaded.has(id));
      if (failedIds.length) {
        setSelectionError('Could not load every case in this folder. Retry the selection after the failed folders finish loading.');
        return;
      }
      const allCases = descendantIds.flatMap((id) => loaded.get(id) ?? []);
      const expectedCount = descendantIds.reduce((count, id) => count + (liveCounts[id] ?? 0), 0);
      if (allCases.length !== expectedCount) {
        setSelectionError('The folder did not return all of its cases. Retry before selecting it.');
        return;
      }
      selectableCases = allCases;
      selectableIds = allCases.map((testCase) => testCase.id).filter((id) => !excludedIds?.includes(id));
    }

    const allSelected = selectableIds.length > 0 && selectableIds.every((id) => {
      const testCase = selectableCases.find((entry) => entry.id === id);
      return testCase ? isFullySelected(testCase) : selectedSet.has(id);
    });
    const next = new Set(selectedSet);
    selectableIds.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
    if (onOutlineSelectionsChange) {
      const nextOutlines = { ...(outlineSelections ?? {}) };
      selectableIds.forEach((id) => {
        const outlineRows = compileScenarioOutline(selectableCases.find((entry) => entry.id === id)?.content ?? '');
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
    const allVisibleSelected = visibleTestCases.length > 0 && visibleTestCases.every(isFullySelected);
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
    const willExpand = !expandedFolders.has(folderId);
    setExpandedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
    if (willExpand && !filteredMode && !loadedTests.has(folderId)) {
      void loadFolder(folderId);
    }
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
  const loadingCount = loadingFolderIds.size;

  const renderRow = (index: number, style: CSSProperties) => {
    const row = rows[index];
    if (row.type === 'folder') {
      const expectedCount = totalVisibleCounts[row.folderId] ?? 0;
      const selectedCount = selectedFolderCounts[row.folderId] ?? 0;
      const hasPartialOutline = partialCaseIds.some((testCase) => testCase.folderId != null && descendantFolderIds.get(row.folderId)?.has(testCase.folderId));
      const allChecked = expectedCount > 0 && selectedCount === expectedCount && !hasPartialOutline;
      const someChecked = selectedCount > 0 && !allChecked;
      const expanded = expandedFolders.has(row.folderId);
      const loading = loadingFolderIds.has(row.folderId);
      const failed = failedFolderIds.has(row.folderId);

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
          {expectedCount > 0 && (
            <input
              type="checkbox"
              className="rounded border-[var(--hairline)]"
              checked={allChecked}
              ref={(element) => { if (element) element.indeterminate = someChecked; }}
              onChange={() => void handleToggleFolder(row.folderId)}
              disabled={disabled || loading}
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
          {expectedCount > 0 && (
            <span className="text-xs text-[var(--muted-foreground)]">
              {selectedCount}/{expectedCount}
            </span>
          )}
          {loading && <span className="text-xs text-[var(--muted-foreground)]">Loading…</span>}
          {failed && (
            <button type="button" onClick={() => void loadFolder(row.folderId)} className="text-xs text-[var(--destructive)] underline">
              Retry
            </button>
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
              disabled={disabled}
              checked={outlineRows.length && rowSelectionEnabled ? allRowsSelected : selectedSet.has(row.testCase.id)}
              ref={(element) => { if (element) element.indeterminate = rowSelectionEnabled && someRowsSelected; }}
              onChange={() => (
                outlineRows.length && rowSelectionEnabled
                  ? handleToggleTestCase(row.testCase)
                  : handleToggle(row.testCase.id)
              )}
              data-testid={`testcase-selector-tc-${row.testCase.id}`}
            />
            <TestCaseRefTitle
              reference={row.testCase.refId ?? `#${row.testCase.id}`}
              title={row.testCase.title}
              titleClassName="text-sm text-[var(--ink)]"
              className="min-w-0 flex-1"
            />
            <AssignmentAnnotation text={caseAnnotations?.[row.testCase.id]} />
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
          disabled={disabled || !rowSelectionEnabled}
          data-testid={`testcase-selector-row-${row.testCase.id}-${row.outlineRow.outlineIdx}`}
        />
        <TestCaseRefTitle
          reference={`${row.testCase.refId}#${row.outlineRow.outlineIdx}`}
          title={row.outlineRow.title}
          titleClassName="text-sm text-[var(--ink)]"
          className="min-w-0 flex-1"
        />
        <AssignmentAnnotation text={rowAnnotations?.[`${row.testCase.id}:${row.outlineRow.outlineIdx}`]} />
        <span className="hidden max-w-52 truncate text-xs text-[var(--muted-foreground)] sm:inline">
          {Object.entries(row.outlineRow.rowData).slice(0, 3).map(([key, value]) => `${key}=${value}`).join(', ')}
        </span>
      </label>
    );
  };

  return (
    <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="flex items-center justify-between border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2">
        <span className="text-sm font-medium text-[var(--ink)]">Test Cases</span>
        <button
          type="button"
          disabled={disabled}
          onClick={handleSelectAll}
          className="text-xs text-[var(--primary)] hover:underline"
          data-testid="testcase-selector-toggle-visible"
        >
          {visibleTestCases.length > 0 && visibleTestCases.every(isFullySelected)
            ? 'Deselect visible'
            : 'Select visible'}
        </button>
      </div>

      {rows.length === 0 ? (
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

      {(selectionError || failedFolderIds.size > 0) && (
        <div className="border-t border-[var(--hairline)] bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
          {selectionError || 'Some folders could not be loaded. Use Retry on a folder before selecting its cases.'}
        </div>
      )}

      <div className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
        {selected.length} selected · {selectedVisibleCount} of {visibleTestCases.length} visible
        {loadingCount ? ` · Loading ${loadingCount} folder${loadingCount === 1 ? '' : 's'}` : ''}
      </div>
    </div>
  );
}
