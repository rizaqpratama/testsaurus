'use client';

import {
  TEST_CASE_STATUSES,
  TEST_CASE_PRIORITIES,
  TEST_CASE_AUTOMATION_COVERAGES,
} from '@testsaurus/shared';
import type {
  TestCaseStatus,
  TestCasePriority,
  TestCaseAutomationCoverage,
} from '@/types';
import { cn } from '@/lib/cn';

/**
 * Always-visible filters for the three fields that describe a test case's
 * state. Kept out of the advanced section because they are the ones reached for
 * most, and because they carry defaults — a filter with a default is useless if
 * you have to expand something to discover it is on.
 *
 * An empty group means "no filter", never "match nothing", so deselecting
 * everything can never dead-end into a guaranteed-empty result set.
 */

// Same CSS-var palette the result rows use for status/priority badges, so a
// pill and the badge it filters on are visibly the same thing.
const STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  active: 'bg-[var(--chart-2)]/20 text-[var(--chart-2)]',
  deprecated: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const PRIORITY_CLASS: Record<TestCasePriority, string> = {
  low: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  medium: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  high: 'bg-[var(--gold)]/20 text-[var(--gold)]',
  critical: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const COVERAGE_CLASS: Record<TestCaseAutomationCoverage, string> = {
  manual: 'bg-[var(--gold)]/20 text-[var(--gold)]',
  auto: 'bg-[var(--chart-2)]/20 text-[var(--chart-2)]',
  modified: 'bg-[var(--accent)]/20 text-[var(--accent)]',
  skipped: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  other: 'bg-[var(--chart-3)]/20 text-[var(--chart-3)]',
};

/** Coverage is the one field whose raw value does not read as a label. */
const COVERAGE_LABEL: Record<TestCaseAutomationCoverage, string> = {
  manual: 'Manual',
  auto: 'Auto',
  modified: 'Modified',
  skipped: 'Skipped',
  other: 'Other',
};

const PILL_BASE =
  'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer border';
const PILL_OFF =
  'bg-transparent border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--border-medium)]';

function Pill({
  label,
  active,
  activeClass,
  onClick,
}: {
  label: string;
  active: boolean;
  activeClass: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(PILL_BASE, active ? `${activeClass} border-transparent` : PILL_OFF)}
    >
      {label}
    </button>
  );
}

function PillGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10px] uppercase tracking-wide text-[var(--muted-foreground)] shrink-0">
        {label}
      </span>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

export interface FilterPillsValue {
  status: string[];
  priority: string[];
  coverage: string[];
}

export default function FilterPills({
  value,
  onChange,
}: {
  value: FilterPillsValue;
  onChange: (next: FilterPillsValue) => void;
}) {
  const toggle = (group: keyof FilterPillsValue, option: string) => {
    const current = value[group];
    onChange({
      ...value,
      [group]: current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border)] px-4 py-2">
      <PillGroup label="Coverage">
        {/* "All" is the name for the empty state rather than a value of its own,
            so it is active exactly when nothing is selected. */}
        <Pill
          label="All"
          active={value.coverage.length === 0}
          activeClass="bg-[var(--accent)]/20 text-[var(--accent)]"
          onClick={() => onChange({ ...value, coverage: [] })}
        />
        {TEST_CASE_AUTOMATION_COVERAGES.map((c) => (
          <Pill
            key={c}
            label={COVERAGE_LABEL[c]}
            active={value.coverage.includes(c)}
            activeClass={COVERAGE_CLASS[c]}
            onClick={() => toggle('coverage', c)}
          />
        ))}
      </PillGroup>

      <PillGroup label="Priority">
        {TEST_CASE_PRIORITIES.map((p) => (
          <Pill
            key={p}
            label={p}
            active={value.priority.includes(p)}
            activeClass={PRIORITY_CLASS[p]}
            onClick={() => toggle('priority', p)}
          />
        ))}
      </PillGroup>

      <PillGroup label="Status">
        {TEST_CASE_STATUSES.map((s) => (
          <Pill
            key={s}
            label={s}
            active={value.status.includes(s)}
            activeClass={STATUS_CLASS[s]}
            onClick={() => toggle('status', s)}
          />
        ))}
      </PillGroup>
    </div>
  );
}
