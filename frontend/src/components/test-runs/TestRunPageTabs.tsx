'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/cn';

function buildQuery(searchParams: URLSearchParams): string {
  const build = searchParams.get('build');
  if (!build) return '';
  return `?build=${encodeURIComponent(build)}`;
}

export default function TestRunPageTabs({
  projectId,
  runId,
  showSettings = true,
}: {
  projectId: number;
  runId: number;
  showSettings?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const base = `/projects/${projectId}/test-runs/${runId}`;
  const buildQueryString = buildQuery(searchParams);

  const isSettings =
    pathname === `${base}/settings` ||
    pathname.startsWith(`${base}/settings/`) ||
    pathname === `${base}/schedule`;
  const isReview = pathname === `${base}/review`;

  const resultsHref = `${base}${buildQueryString}`;
  const reviewHref = `${base}/review${buildQueryString}`;
  const settingsHref = `${base}/settings${buildQueryString}`;

  const tabClass = (active: boolean) =>
    cn(
      'rounded-[var(--rounded-md)] px-3 py-1.5 text-sm font-medium transition-colors',
      active
        ? 'bg-[var(--surface-strong)] text-[var(--ink)]'
        : 'text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)] hover:text-[var(--foreground)]',
    );

  return (
    <nav
      className="inline-flex flex-wrap items-center gap-1 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1"
      aria-label="Test run sections"
      data-testid="test-run-page-tabs"
    >
      <Link
        href={resultsHref}
        className={tabClass(!isSettings && !isReview)}
        aria-current={!isSettings && !isReview ? 'page' : undefined}
        data-testid="test-run-tab-results"
      >
        Results
      </Link>
      <Link href={reviewHref} className={tabClass(isReview)} aria-current={isReview ? 'page' : undefined} data-testid="test-run-tab-review">
        Review
      </Link>
      {showSettings && (
        <Link
          href={settingsHref}
          className={tabClass(isSettings)}
          aria-current={isSettings ? 'page' : undefined}
          data-testid="test-run-tab-settings"
        >
          Settings
        </Link>
      )}
    </nav>
  );
}
