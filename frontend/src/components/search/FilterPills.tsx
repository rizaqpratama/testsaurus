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
    // Two rows rather than one wrapping run: Status shares a vocabulary with
    // Priority ("high"/"active" are both bare lowercase words), so letting them
    // sit side by side made the boundary between the two groups hard to read.
    <div className="flex flex-col gap-2 border-b border-[var(--border)] px-4 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
    </div>
  );
}
