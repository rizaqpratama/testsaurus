'use client';

import { useMemo, useState } from 'react';
import type { Folder, TestCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import TestCaseSelector from '@/components/test-runs/TestCaseSelector';
import TestCaseFilterPanel from './TestCaseFilterPanel';
import TestCaseSortControl, { DEFAULT_TEST_CASE_SORT } from './TestCaseSortControl';
import { useTestCaseFilter } from './hooks/useTestCaseFilter';
import Spinner from '@/components/ui/Spinner';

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

function compareTestCases(sort: TestCaseSort) {
  return (a: TestCase, b: TestCase) => {
    if (sort.sortBy === 'sequence') return 0;
    const left = String(a[sort.sortBy === 'coverage' ? 'automationTestCoverage' : sort.sortBy] ?? '');
    const right = String(b[sort.sortBy === 'coverage' ? 'automationTestCoverage' : sort.sortBy] ?? '');
    const result = left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
    return sort.sortDir === 'asc' ? result : -result;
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
    return [...source]
      .filter((testCase) => allowedIds.has(testCase.id) && !excluded.has(testCase.id))
      .sort(compareTestCases(sort));
  }, [allowedIds, excluded, filter.applied, filter.results, sort, testCases]);

  return (
    <div className="flex flex-col gap-4" data-testid="test-case-selection-explorer">
      <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
        <div className="flex items-center border-b border-[var(--hairline)] px-2 py-1.5">
          <span className="text-[var(--caption)] font-semibold text-[var(--ink)]">Search &amp; Filter</span>
        </div>
        <TestCaseFilterPanel
          projectId={projectId}
          draft={filter.draft}
          onDraftChange={filter.setDraft}
          onApply={filter.apply}
          onClear={filter.clear}
          isApplied={filter.applied !== null}
          loading={filter.loading}
        />
      </div>

      <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-3">
        <div className="mb-1 flex min-h-8 items-center gap-2 px-2 py-1.5">
          {filter.loading && (
            <span className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <Spinner className="size-3" />
              {filter.total > 0 ? `Loading ${filter.loadedCount} of ${filter.total}…` : 'Searching…'}
            </span>
          )}
          {!filter.loading && filter.error && (
            <span className="text-xs text-[var(--destructive)]">{filter.error}</span>
          )}
          {!filter.loading && !filter.error && filter.applied !== null && (
            <span className="text-xs text-[var(--muted-foreground)]">
              · {visibleTestCases.length} result{visibleTestCases.length === 1 ? '' : 's'} in this scope
            </span>
          )}
          <div className="ml-auto shrink-0">
            <TestCaseSortControl value={sort} onChange={setSort} />
          </div>
        </div>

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
          hideFilters
          embedded
        />
      </div>
    </div>
  );
}
