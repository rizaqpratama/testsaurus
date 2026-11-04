'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const REVIEW_SECTIONS = [
  ['stale', 'Stale Test Cases With Run'],
  ['multiple-measured-runs', 'Test Cases in Multiple Measured Runs'],
  ['invalid-gherkin', 'Invalid Gherkin'],
] as const;

type ReviewSection = (typeof REVIEW_SECTIONS)[number][0];

function sectionFromPath(pathname: string): ReviewSection {
  if (pathname.includes('/multiple-measured-runs')) return 'multiple-measured-runs';
  if (pathname.includes('/invalid-gherkin')) return 'invalid-gherkin';
  return 'stale';
}

export default function ReviewAnomalyPage({ projectId, children }: { projectId: number; children: React.ReactNode }) {
  const pathname = usePathname();
  const queue = sectionFromPath(pathname);
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8 text-[var(--foreground)]">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Review Anomaly</h1>
        <p className="text-sm text-[var(--muted-foreground)]">Review current source cases and saved next-execution configuration. Execution history is unchanged.</p>
      </header>
      <nav aria-label="Review anomaly sections" className="flex flex-wrap gap-2">
        {REVIEW_SECTIONS.map(([value, label]) => (
          <Link key={value} href={`/projects/${projectId}/review-anomaly/${value}`} aria-current={value === queue ? 'page' : undefined}
            className={cn('rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--ring)]',
              value === queue ? 'bg-[var(--surface-strong)] text-[var(--ink)]' : 'text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)]')}>
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </main>
  );
}
