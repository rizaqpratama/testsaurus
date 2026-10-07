'use client';

import type { ReactNode } from 'react';
import TestCaseFilterPanel from '@/components/test-cases/TestCaseFilterPanel';
import TestCaseSortControl from '@/components/test-cases/TestCaseSortControl';
import Spinner from '@/components/ui/Spinner';
import type { TestCaseSort } from '@/lib/api/test-cases';
import type { TestCaseFilterValue } from '@/components/test-cases/hooks/useTestCaseFilter';

interface FilterState {
  draft: TestCaseFilterValue;
  setDraft: (draft: TestCaseFilterValue) => void;
  apply: () => void;
  clear: () => void;
  applied: TestCaseFilterValue | null;
  loading: boolean;
  loadedCount: number;
  total: number;
  error: string;
}

interface Props {
  projectId: number;
  sort: TestCaseSort;
  onSortChange: (sort: TestCaseSort) => void;
  filter: FilterState;
  onFilterApply?: () => void;
  onFilterClear?: () => void;
  resultCount?: number;
  variant?: 'split' | 'compact';
  children?: ReactNode;
  'data-testid'?: string;
}

function FilterCard({
  projectId,
  sort,
  onSortChange,
  filter,
  onFilterApply,
  onFilterClear,
  includeSortInHeader,
}: {
  projectId: number;
  sort: TestCaseSort;
  onSortChange: (sort: TestCaseSort) => void;
  filter: FilterState;
  onFilterApply?: () => void;
  onFilterClear?: () => void;
  includeSortInHeader?: boolean;
}) {
  return (
    <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] px-3 py-2">
        <span className={includeSortInHeader
          ? 'text-xs font-semibold text-[var(--ink)]'
          : 'text-[var(--caption)] font-semibold text-[var(--ink)]'}>
          Search &amp; {includeSortInHeader ? 'filter' : 'Filter'}
        </span>
        {includeSortInHeader && (
          <TestCaseSortControl value={sort} onChange={onSortChange} />
        )}
      </div>
      <div className={includeSortInHeader ? 'p-2' : undefined}>
        <TestCaseFilterPanel
          projectId={projectId}
          draft={filter.draft}
          onDraftChange={filter.setDraft}
          onApply={onFilterApply ?? filter.apply}
          onClear={onFilterClear ?? filter.clear}
          isApplied={filter.applied != null}
          loading={filter.loading}
        />
      </div>
      {includeSortInHeader && filter.loading && (
        <p className="border-t border-[var(--hairline)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
          Loading matches… {filter.loadedCount} of {filter.total}
        </p>
      )}
      {includeSortInHeader && filter.error && (
        <p className="border-t border-[var(--hairline)] px-3 py-2 text-xs text-[var(--destructive)]">
          {filter.error}
        </p>
      )}
    </div>
  );
}

export default function TestCaseExplorerShell({
  projectId,
  sort,
  onSortChange,
  filter,
  onFilterApply,
  onFilterClear,
  resultCount,
  variant = 'split',
  children,
  'data-testid': dataTestId,
}: Props) {
  if (variant === 'compact') {
    return (
      <FilterCard
        projectId={projectId}
        sort={sort}
        onSortChange={onSortChange}
        filter={filter}
        onFilterApply={onFilterApply}
        onFilterClear={onFilterClear}
        includeSortInHeader
      />
    );
  }

  return (
    <div className="flex flex-col gap-4" data-testid={dataTestId ?? 'test-case-explorer-shell'}>
      <FilterCard
        projectId={projectId}
        sort={sort}
        onSortChange={onSortChange}
        filter={filter}
        onFilterApply={onFilterApply}
        onFilterClear={onFilterClear}
      />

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
          {!filter.loading && !filter.error && filter.applied != null && resultCount != null && (
            <span className="text-xs text-[var(--muted-foreground)]">
              · {resultCount} result{resultCount === 1 ? '' : 's'} in this scope
            </span>
          )}
          <div className="ml-auto shrink-0">
            <TestCaseSortControl value={sort} onChange={onSortChange} />
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
