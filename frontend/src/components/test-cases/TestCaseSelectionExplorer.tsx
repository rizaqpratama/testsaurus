'use client';

import { useMemo, useState } from 'react';
import type { Folder, TestCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import TestCaseSelectionTree from './TestCaseSelectionTree';
import TestCaseExplorerShell from './TestCaseExplorerShell';
import { DEFAULT_TEST_CASE_SORT } from './TestCaseSortControl';
import { useTestCaseFilter } from './hooks/useTestCaseFilter';

interface Props {
  projectId: number;
  folders: Folder[];
  counts: Record<number, number>;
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

/**
 * Selection-only composition of the test-case explorer.
 *
 * Filtering and sorting deliberately use the same controls and query hook as
 * ProjectTree, so changes to explorer search behavior reach every test-run
 * create/edit flow without another implementation to update.
 */
export default function TestCaseSelectionExplorer({
  projectId,
  folders,
  counts,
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
  const [sort, setSort] = useState<TestCaseSort>(DEFAULT_TEST_CASE_SORT);
  const filter = useTestCaseFilter(projectId, sort);
  const allowedFolderIds = useMemo(() => new Set(folders.map((folder) => folder.id)), [folders]);
  const excluded = useMemo(() => new Set(excludedIds ?? []), [excludedIds]);

  const visibleTestCases = useMemo(() => {
    if (filter.applied === null) return null;
    return (filter.results ?? []).filter((testCase) =>
      testCase.folderId != null && allowedFolderIds.has(testCase.folderId) && !excluded.has(testCase.id),
    );
  }, [allowedFolderIds, excluded, filter.applied, filter.results]);

  return (
    <TestCaseExplorerShell
      data-testid="test-case-selection-explorer"
      projectId={projectId}
      sort={sort}
      onSortChange={setSort}
      filter={filter}
      resultCount={visibleTestCases?.length}
      variant="split"
    >
      <TestCaseSelectionTree
        projectId={projectId}
        folders={folders}
        counts={counts}
        sort={sort}
        filteredTestCases={visibleTestCases}
        selected={selected}
        knownTestCases={knownTestCases}
        disabled={disabled}
        caseAnnotations={caseAnnotations}
        rowAnnotations={rowAnnotations}
        excludedIds={excludedIds}
        onChange={onChange}
        outlineSelections={outlineSelections}
        onOutlineSelectionsChange={onOutlineSelectionsChange}
        showOutlineRows={showOutlineRows}
        onLoadedCasesChange={onLoadedCasesChange}
      />
    </TestCaseExplorerShell>
  );
}
