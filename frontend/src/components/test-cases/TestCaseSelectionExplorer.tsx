'use client';

import { useMemo, useState } from 'react';
import type { Folder, PlanRoutingIndex, TestCase } from '@/types';
import { countPlanRoutingCoverage, planRoutesForCase } from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import TestCaseSelector from '@/components/test-runs/TestCaseSelector';
import TestCaseFilterPanel from './TestCaseFilterPanel';
import TestCaseSortControl, { DEFAULT_TEST_CASE_SORT } from './TestCaseSortControl';
import { useTestCaseFilter } from './hooks/useTestCaseFilter';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';

type RoutingChipFilter = 'all' | 'in-plan' | 'not-in-plan';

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
  planRoutingIndex?: PlanRoutingIndex | null;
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

function isCaseInPlan(index: PlanRoutingIndex, testCase: TestCase): boolean {
  return planRoutesForCase(index, testCase).length > 0;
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
  planRoutingIndex = null,
}: Props) {
  const [sort, setSort] = useState<TestCaseSort>(DEFAULT_TEST_CASE_SORT);
  const [routingFilter, setRoutingFilter] = useState<RoutingChipFilter>('all');
  const filter = useTestCaseFilter(projectId, sort);
  const allowedIds = useMemo(() => new Set(testCases.map((testCase) => testCase.id)), [testCases]);
  const excluded = useMemo(() => new Set(excludedIds ?? []), [excludedIds]);
  const routingCoverage = useMemo(
    () => countPlanRoutingCoverage(planRoutingIndex, testCases),
    [planRoutingIndex, testCases],
  );

  const visibleTestCases = useMemo(() => {
    const source = filter.applied === null ? testCases : (filter.results ?? []);
    return [...source]
      .filter((testCase) => allowedIds.has(testCase.id) && !excluded.has(testCase.id))
      .sort(compareTestCases(sort));
  }, [allowedIds, excluded, filter.applied, filter.results, sort, testCases]);

  const routingFilteredTestCases = useMemo(() => {
    if (!planRoutingIndex?.previewable || routingFilter === 'all') return visibleTestCases;
    return visibleTestCases.filter((testCase) => {
      const inPlan = isCaseInPlan(planRoutingIndex, testCase);
      return routingFilter === 'in-plan' ? inPlan : !inPlan;
    });
  }, [planRoutingIndex, routingFilter, visibleTestCases]);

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
        {planRoutingIndex && !planRoutingIndex.previewable && (
          <p
            className="mb-3 rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]"
            data-testid="plan-routing-opaque-note"
          >
            This plan has jobs without Testsaurus routing tags. Pick tags on each job in Job Plans, then save, to preview routing here.
          </p>
        )}

        {planRoutingIndex?.previewable && (
          <div className="mb-3 flex flex-col gap-2">
            {planRoutingIndex.requestedBranch !== planRoutingIndex.branchName && (
              <p
                className="text-xs text-[var(--muted-foreground)]"
                data-testid="plan-routing-branch-note"
              >
                Routing uses {planRoutingIndex.branchName} jobs (requested {planRoutingIndex.requestedBranch}).
              </p>
            )}
            <div className="flex flex-wrap gap-2" data-testid="plan-routing-filter-chips">
              {([
                ['all', 'All'],
                ['in-plan', `In this plan (${routingCoverage?.inPlan ?? 0})`],
                ['not-in-plan', `Not in any job (${routingCoverage?.notInPlan ?? 0})`],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRoutingFilter(value)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    routingFilter === value
                      ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--ink)]'
                      : 'border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)]',
                  )}
                  data-testid={`plan-routing-filter-${value}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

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
          testCases={routingFilteredTestCases}
          selected={selected}
          excludedIds={excludedIds}
          onChange={onChange}
          outlineSelections={outlineSelections}
          onOutlineSelectionsChange={onOutlineSelectionsChange}
          showOutlineRows={showOutlineRows}
          loadStatus={loadStatus}
          hideFilters
          embedded
          planRoutingIndex={planRoutingIndex}
        />
      </div>
    </div>
  );
}
