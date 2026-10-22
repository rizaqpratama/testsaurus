import type { ReactNode } from 'react';

/** Shared presentation for the explorer and review search/filter panels. */
export default function TestCaseFilterCard({ children, title = 'Search & Filter', headerActions }: {
  children: ReactNode;
  title?: string;
  headerActions?: ReactNode;
}) {
  return (
    <div data-slot="test-case-filter-card" className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] px-3 py-2">
        <span className="text-[var(--caption)] font-semibold text-[var(--ink)]">{title}</span>
        {headerActions}
      </div>
      {children}
    </div>
  );
}
