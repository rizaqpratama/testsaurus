'use client';

import { useMemo, useState } from 'react';
import type { Folder, TestCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import { sortTestCases } from '@/lib/test-case-sort';
import TestCaseSelector from '@/components/test-runs/TestCaseSelector';
import TestCaseExplorerShell from './TestCaseExplorerShell';
import { DEFAULT_TEST_CASE_SORT } from './TestCaseSortControl';
import { useTestCaseFilter } from './hooks/useTestCaseFilter';

interface Props {
  projectId: number;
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
  testCases,
  selected,
  excludedIds,
  onChange,
  outlineSelections,
  onOutlineSelectionsChange,
  showOutlineRows = false,
  loadStatus,
}: Props) {
  const [sort, setSort] = useState<TestCaseSort>(DEFAULT_TEST_CASE_SORT);
  const filter = useTestCaseFilter(projectId, sort);
  const allowedIds = useMemo(() => new Set(testCases.map((testCase) => testCase.id)), [testCases]);
  const excluded = useMemo(() => new Set(excludedIds ?? []), [excludedIds]);

  const visibleTestCases = useMemo(() => {
    const source = filter.applied === null ? testCases : (filter.results ?? []);
    return sortTestCases(
      source.filter((testCase) => allowedIds.has(testCase.id) && !excluded.has(testCase.id)),
      sort,
    );
  }, [allowedIds, excluded, filter.applied, filter.results, sort, testCases]);

  return (
    <TestCaseExplorerShell
      data-testid="test-case-selection-explorer"
      projectId={projectId}
      sort={sort}
      onSortChange={setSort}
      filter={filter}
      resultCount={visibleTestCases.length}
      variant="split"
    >
      <TestCaseSelector
        folders={folders}
        testCases={visibleTestCases}
        selected={selected}
        excludedIds={excludedIds}
        onChange={onChange}
        outlineSelections={outlineSelections}
        onOutlineSelectionsChange={onOutlineSelectionsChange}
        showOutlineRows={showOutlineRows}
        loadStatus={loadStatus}
        embedded
      />
    </TestCaseExplorerShell>
  );
}
