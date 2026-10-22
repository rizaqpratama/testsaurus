'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/cn';

export default function TestRunPageTabs({
  projectId,
  runId,
}: {
  projectId: number;
  runId: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isSettings = pathname.includes(`/test-runs/${runId}/settings/`) || pathname.endsWith('/settings') || pathname.endsWith('/schedule');
  const query = searchParams.toString();
  const resultsHref = `/projects/${projectId}/test-runs/${runId}${query ? `?${query}` : ''}`;
  const settingsHref = `/projects/${projectId}/test-runs/${runId}/settings`;

  const tabClass = (active: boolean) =>
    cn(
      'rounded-[var(--rounded-md)] px-3 py-1.5 text-sm font-medium transition-colors',
      active
        ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-sm'
        : 'text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)] hover:text-[var(--foreground)]',
    );

  return (
    <nav
      className="inline-flex items-center gap-1 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1"
      aria-label="Test run sections"
      data-testid="test-run-page-tabs"
    >
      <Link
        href={resultsHref}
        className={tabClass(!isSettings)}
        aria-current={!isSettings ? 'page' : undefined}
        data-testid="test-run-tab-results"
      >
        Results
      </Link>
      <Link
        href={settingsHref}
        className={tabClass(isSettings)}
        aria-current={isSettings ? 'page' : undefined}
        data-testid="test-run-tab-settings"
      >
        Settings
      </Link>
    </nav>
  );
}
