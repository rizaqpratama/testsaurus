'use client';

import { useState } from 'react';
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
 * Filters for the three fields that describe a test case's state.
 *
 * Collapsed by default, but the header always reports how many groups are
 * narrowing. That summary is what makes collapsing safe: these carry defaults,
 * and a default nobody can see is a default nobody can trust — on production
 * data the defaults hide roughly half the corpus.
 *
 * An empty group means "no filter", never "match nothing", so deselecting
 * everything can never dead-end into a guaranteed-empty result set.
 */

/**
 * Selected pills are filled solid, not tinted: a filter you have to squint at
 * is a filter you forget is on.
 *
 * Fills are literal hex rather than theme vars so the pairing holds in both
 * themes — these tones are light in either, so dark ink reads on them
 * regardless. Measured WCAG contrast against #26251e: green 8.3, blue 7.8,
 * purple 7.2, grey 5.7, gold 4.9. The app's saturated badge colours were tried
 * first and rejected — #1f8a65, #f54e00 and #8d8a7d all land under 4.5 against
 * either foreground.
 *
 * `deprecated`/`critical` are the exception, using the design system's own
 * destructive pairing so danger keeps looking like danger everywhere.
 */
const INK = 'text-[#26251e]';
const DANGER = 'bg-[var(--destructive)] text-[var(--destructive-foreground)]';

const STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: `bg-[#a09e96] ${INK}`,
  active: `bg-[#9fc9a2] ${INK}`,
  deprecated: DANGER,
};

const PRIORITY_CLASS: Record<TestCasePriority, string> = {
  low: `bg-[#a09e96] ${INK}`,
  medium: `bg-[#9fbbe0] ${INK}`,
  high: `bg-[#c08532] ${INK}`,
  critical: DANGER,
};

const COVERAGE_CLASS: Record<TestCaseAutomationCoverage, string> = {
  manual: `bg-[#c08532] ${INK}`,
  auto: `bg-[#9fc9a2] ${INK}`,
  modified: `bg-[#9fbbe0] ${INK}`,
  stale: `bg-[#d4a574] ${INK}`,
  skipped: `bg-[#a09e96] ${INK}`,
  other: `bg-[#c0a8dd] ${INK}`,
};

/** "All" is a neutral state, not a value, so it inverts rather than takes a hue. */
const ALL_CLASS = 'bg-[var(--foreground)] text-[var(--background)]';

/** Coverage is the one field whose raw value does not read as a label. */
const COVERAGE_LABEL: Record<TestCaseAutomationCoverage, string> = {
  manual: 'Manual',
  auto: 'Auto',
  modified: 'Modified',
  stale: 'Stale',
  skipped: 'Skipped',
  other: 'Other',
};

const PILL_BASE =
  'inline-flex items-center rounded-full px-2 py-0.5 text-xs transition-colors cursor-pointer border';
// Unselected pills stay deliberately plain so the filled ones carry the signal.
const PILL_OFF =
  'font-normal bg-transparent border-[var(--border)] text-[var(--muted-foreground)] hover:border-[var(--border-medium)] hover:text-[var(--foreground)]';
const PILL_ON = 'font-semibold border-transparent';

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
      className={cn(PILL_BASE, active ? `${activeClass} ${PILL_ON}` : PILL_OFF)}
    >
      {label}
    </button>
  );
}

function PillGroup({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    // Label above its pills, not beside them: inline, a muted label sat level
    // with the pills and read as one more thing in the run rather than the name
    // of the group. Stacked and in the foreground weight, it heads the group.
    <div className={cn('flex flex-col gap-1', className)}>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--foreground)]">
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

/**
 * A group only counts when it actually narrows: empty means "no filter", and
 * every value selected matches everything, so neither is worth reporting as an
 * active filter.
 */
const isNarrowing = (selected: string[], total: number) =>
  selected.length > 0 && selected.length < total;

export function countActiveFilters(value: FilterPillsValue): number {
  return [
    isNarrowing(value.coverage, TEST_CASE_AUTOMATION_COVERAGES.length),
    isNarrowing(value.priority, TEST_CASE_PRIORITIES.length),
    isNarrowing(value.status, TEST_CASE_STATUSES.length),
  ].filter(Boolean).length;
}

export default function FilterPills({
  value,
  onChange,
  insetClass = 'px-4',
  neutral = false,
}: {
  value: FilterPillsValue;
  onChange: (next: FilterPillsValue) => void;
  /**
   * Horizontal inset for the header and body rows. Defaults to the dialog's
   * px-4; the tree panel passes px-2 so this toggle's chevron lines up with the
   * one below it. Set here rather than overridden from outside, because a
   * parent selector can only reach the root and leaves the rows untouched.
   */
  insetClass?: string;
  /** Use a quiet, theme-aware selection in embedded configuration forms. */
  neutral?: boolean;
}) {
  const [expanded, setExpanded] = useState(neutral);

  const toggle = (group: keyof FilterPillsValue, option: string) => {
    const current = value[group];
    onChange({
      ...value,
      [group]: current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option],
    });
  };

  const activeCount = countActiveFilters(value);

  return (
    <div className={cn('border-b border-[var(--border)]', neutral && '[&_button[aria-pressed]]:min-h-8 [&_button[aria-pressed]]:px-3')}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className={cn(
          'flex w-full items-center gap-1.5 py-2 text-xs text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]',
          insetClass,
        )}
      >
        <svg
          className={cn('h-3 w-3 shrink-0 transition-transform', expanded && 'rotate-90')}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        <span>Basic Filter</span>
        {activeCount > 0 && (
          <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] text-[var(--accent-foreground)]">
            {activeCount} active filter{activeCount === 1 ? '' : 's'}
          </span>
        )}
      </button>

      {expanded && (
      // All three groups on one line. They used to be split across two rows
      // because a heading sitting inline with its pills made the boundary
      // between neighbouring groups hard to find; now that each heading sits
      // above its own run, the groups read as distinct and the row fits.
      // gap-x-8 keeps that separation honest, and flex-wrap drops a group to
      // the next line rather than letting it crush at narrow widths.
      <div className={cn('flex flex-wrap items-start gap-x-8 gap-y-3 pb-3', insetClass)}>
          <PillGroup label="Coverage">
            {/* "All" is the name for the empty state rather than a value of its
                own, so it is active exactly when nothing is selected. */}
            <Pill
              label="All"
              active={value.coverage.length === 0}
              activeClass={ALL_CLASS}
              onClick={() => onChange({ ...value, coverage: [] })}
            />
            {TEST_CASE_AUTOMATION_COVERAGES.map((c) => (
              <Pill
                key={c}
                label={COVERAGE_LABEL[c]}
                active={value.coverage.includes(c)}
                activeClass={neutral ? ALL_CLASS : COVERAGE_CLASS[c]}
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
                activeClass={neutral ? ALL_CLASS : PRIORITY_CLASS[p]}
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
                activeClass={neutral ? ALL_CLASS : STATUS_CLASS[s]}
                onClick={() => toggle('status', s)}
              />
            ))}
          </PillGroup>
      </div>
      )}
    </div>
  );
}
