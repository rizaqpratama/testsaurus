'use client';

import { ArrowDownAZ, ArrowUpAZ } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import type { TestCaseSort } from '@/lib/api/test-cases';

export const DEFAULT_TEST_CASE_SORT: TestCaseSort = { sortBy: 'sequence', sortDir: 'asc' };

const SORT_OPTIONS: { value: TestCaseSort['sortBy']; label: string }[] = [
  { value: 'sequence', label: 'Manual' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'priority', label: 'Priority' },
  { value: 'coverage', label: 'Coverage' },
];

/**
 * Sort selector for a test-case list. Ordering happens backend-side; this only
 * names the field and direction. "Manual" is the drag-and-drop sequence — its
 * direction toggle is hidden because reversing a hand-made order is never what
 * anyone means.
 */
export default function TestCaseSortControl({
  value,
  onChange,
}: {
  value: TestCaseSort;
  onChange: (next: TestCaseSort) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-[var(--muted-foreground)]">Sort</span>
      <Select
        value={value.sortBy}
        onValueChange={(sortBy) =>
          // A fresh field starts ascending — carrying a stale desc over from
          // another column reads as a broken sort.
          onChange({ sortBy: sortBy as TestCaseSort['sortBy'], sortDir: 'asc' })
        }
      >
        <SelectTrigger size="sm" className="h-6 w-28 bg-[var(--background)] text-xs" aria-label="Sort test cases by">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {SORT_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value.sortBy !== 'sequence' && (
        <button
          type="button"
          title={value.sortDir === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
          aria-label={value.sortDir === 'asc' ? 'Sort descending' : 'Sort ascending'}
          onClick={() => onChange({ ...value, sortDir: value.sortDir === 'asc' ? 'desc' : 'asc' })}
          className="p-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]"
        >
          {value.sortDir === 'asc' ? <ArrowDownAZ className="size-3.5" /> : <ArrowUpAZ className="size-3.5" />}
        </button>
      )}
    </div>
  );
}
