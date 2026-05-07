'use client';

import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useCallback } from 'react';
import type { TestCase } from '@/types';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';

// Colors aligned with DESIGN.md warm palette
const STATUS_COLORS: Record<string, string> = {
  draft: '#c08532',    // gold — neutral/pending
  active: '#1f8a65',  // success green from design system
  deprecated: '#cf2d56', // destructive crimson from design system
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#a09e96',     // warm muted gray
  medium: '#c08532',  // gold
  high: '#f54e00',    // accent orange from design system
  critical: '#cf2d56', // destructive crimson from design system
};

const AUTOMATION_COVERAGE_LABELS: Record<string, string> = {
  manual: 'Manual',
  auto: 'Auto',
  modified: 'Modified',
  skipped: 'Skipped',
  other: 'Other',
};

const AUTOMATION_COVERAGE_COLORS: Record<string, string> = {
  manual: '#c08532',
  auto: '#1f8a65',
  modified: '#f54e00',
  skipped: '#a09e96',
  other: '#8d8a7d',
};

interface TestCaseListProps {
  projectId: number;
  testCases: TestCase[];
  total: number;
  page: number;
  pages: number;
}

export default function TestCaseList({
  projectId,
  testCases,
  total,
  page,
  pages,
}: TestCaseListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const updateParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(key, value);
      else params.delete(key);
      params.delete('page');
      router.push(`${pathname}?${params}`);
    },
    [pathname, router, searchParams],
  );

  const goPage = (p: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', String(p));
    router.push(`${pathname}?${params}`);
  };

  if (testCases.length === 0) {
    return (
      <EmptyState
        title="No test cases found"
        description="Create a test case to get started"
        action={
          <Link href={`/projects/${projectId}/test-cases/new`}>
            <Button size="sm" variant="cta">New Test Case</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm text-[var(--muted-foreground)]">{total} test case{total !== 1 ? 's' : ''}</span>
          <select
            className="text-sm border border-[var(--border)] rounded px-2 py-1 bg-[var(--background)] text-[var(--foreground)]"
            value={searchParams.get('status') || ''}
            onChange={(e) => updateParam('status', e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="deprecated">Deprecated</option>
          </select>
          <select
            className="text-sm border border-[var(--border)] rounded px-2 py-1 bg-[var(--background)] text-[var(--foreground)]"
            value={searchParams.get('priority') || ''}
            onChange={(e) => updateParam('priority', e.target.value)}
          >
            <option value="">All priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>
        <Link href={`/projects/${projectId}/test-cases/new`}>
          <Button size="sm" variant="cta">+ New Test Case</Button>
        </Link>
      </div>

      <div className="bg-[var(--card)] rounded-lg border border-[var(--border)] divide-[var(--border)] overflow-hidden">
        {testCases.map((tc) => (
          <Link
            key={tc.id}
            href={`/projects/${projectId}/test-cases/${tc.id}`}
            className="flex items-center gap-4 px-4 py-3 hover:bg-[var(--surface-300)] dark:hover:bg-[var(--surface-300)] transition-colors"
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--foreground)] truncate">{tc.title}</p>
              <div className="flex items-center gap-2 mt-1">
                {tc.folder && (
                  <span className="text-xs text-[var(--muted-foreground)]">{tc.folder.name}</span>
                )}
                {tc.tags?.map((tag) => (
                  <Badge key={tag.id} label={tag.name} color={tag.color} />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Badge
                label={AUTOMATION_COVERAGE_LABELS[tc.automationTestCoverage] ?? 'Other'}
                color={AUTOMATION_COVERAGE_COLORS[tc.automationTestCoverage] ?? AUTOMATION_COVERAGE_COLORS.other}
              />
              <Badge label={tc.priority} color={PRIORITY_COLORS[tc.priority]} />
              <Badge label={tc.status} color={STATUS_COLORS[tc.status]} />
              <span className="text-xs text-[var(--muted-foreground)]">
                {new Date(tc.updatedAt).toLocaleDateString()}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {pages > 1 && (
        <div className="flex justify-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => goPage(page - 1)}
          >
            Prev
          </Button>
          <span className="px-3 py-1.5 text-sm text-[var(--muted-foreground)]">
            {page} / {pages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pages}
            onClick={() => goPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
