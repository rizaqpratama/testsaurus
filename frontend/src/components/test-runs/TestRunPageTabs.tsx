'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/cn';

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
  const isSettings = pathname === `${base}/settings` || pathname.startsWith(`${base}/settings/`) || pathname === `${base}/schedule`;
  const isReview = pathname === `${base}/review`;
  const isReports = pathname === `${base}/reports`;
  const buildParams = new URLSearchParams();
  const build = searchParams.get('build');
  if (build) buildParams.set('build', build);
  const buildQuery = buildParams.toString();
  const resultsParams = new URLSearchParams(buildParams);
  const executionId = searchParams.get('executionId');
  if (executionId) resultsParams.set('executionId', executionId);
  const resultsQuery = resultsParams.toString();
  const resultsHref = `${base}${resultsQuery ? `?${resultsQuery}` : ''}`;
  const reviewHref = `${base}/review${buildQuery ? `?${buildQuery}` : ''}`;
  const reportsHref = `${base}/reports${buildQuery ? `?${buildQuery}` : ''}`;
  const settingsHref = `/projects/${projectId}/test-runs/${runId}/settings`;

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
        className={tabClass(!isSettings && !isReview && !isReports)}
        aria-current={!isSettings && !isReview && !isReports ? 'page' : undefined}
        data-testid="test-run-tab-results"
      >
        Results
      </Link>
      <Link href={reviewHref} className={tabClass(isReview)} aria-current={isReview ? 'page' : undefined} data-testid="test-run-tab-review">
        Review
      </Link>
      <Link href={reportsHref} className={tabClass(isReports)} aria-current={isReports ? 'page' : undefined} data-testid="test-run-tab-reports">
        Reports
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
