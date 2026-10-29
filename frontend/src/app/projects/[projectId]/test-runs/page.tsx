'use client';

import { useEffect, useState, useCallback } from 'react';
import { Plus, X, Search } from 'lucide-react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { TEST_RUN_STATUS_LABELS, type TestRunStatus } from '@testsaurus/shared';
import type { TestRun, TestSuite } from '@/types';
import { testRunsApi, type TestRunFilters } from '@/lib/api/test-runs';
import { testSuitesApi } from '@/lib/api/test-suites';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import TestRunList from '@/components/test-runs/TestRunList';
import { clampedOtherPage, measuredSectionEmpty, otherSectionEmpty } from '@/components/test-runs/test-run-list-sections';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

const STATUS_FILTERS = [
  'not_started',
  'in_progress',
  'completed',
  'created',
  'pending',
  'running',
  'ingesting',
  'partial',
  'timed_out',
  'failed',
  'stopping',
  'cancelled',
] as const satisfies readonly TestRunStatus[];

const MODE_OPTIONS = [
  { value: 'manual', label: 'Manual' },
  { value: 'automated', label: 'Automated' },
] as const;

export default function TestRunsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);

  const [measuredRuns, setMeasuredRuns] = useState<TestRun[]>([]);
  const [measuredTotal, setMeasuredTotal] = useState(0);
  const [otherTotal, setOtherTotal] = useState(0);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);

  const [filters, setFilters] = useState<TestRunFilters>({});
  const [searchInput, setSearchInput] = useState('');
  const [listVersion, setListVersion] = useState(0);

  const loadSuites = useCallback(async () => {
    try {
      const res = await testSuitesApi.list(pid);
      setSuites(res.data);
    } catch {}
  }, [pid]);

  const load = useCallback(async (f: TestRunFilters, options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    try {
      const shared = { ...f, page: undefined };
      const [measured, other] = await Promise.all([
        testRunsApi.list(pid, { ...shared, page: 1, limit: 50, membership: 'measured' }),
        testRunsApi.list(pid, { ...shared, page: f.page ?? 1, limit: 20, membership: 'other' }),
      ]);
      const requested = f.page ?? 1;
      const nextPage = clampedOtherPage(requested, other.meta.pages, other.meta.total);
      if (nextPage != null && nextPage !== requested) {
        setFilters((prev) => ({ ...prev, page: nextPage }));
        return;
      }
      setMeasuredRuns(measured.data);
      setMeasuredTotal(measured.meta.total);
      setOtherTotal(other.meta.total);
      setRuns(other.data);
      setTotal(measured.meta.total + other.meta.total);
      setPage(other.meta.page);
      setPages(other.meta.pages);
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, [pid]);

  useEffect(() => { loadSuites(); }, [loadSuites]);

  useEffect(() => { load(filters); }, [filters, load]);

  const handleDelete = async () => {
    if (!deleteId) return;
    await testRunsApi.remove(deleteId);
    setDeleteId(null);
    load(filters);
  };

  const updateFilter = <K extends keyof TestRunFilters>(key: K, value: TestRunFilters[K]) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value || undefined, page: 1 };
      if (key === 'q') return next;
      return next;
    });
    if (key === 'q') return;
    setPage(1);
  };

  const clearFilters = () => {
    setFilters({});
    setSearchInput('');
    setPage(1);
  };

  const hasActiveFilters = Object.entries(filters).some(
    ([key, value]) => key !== 'page' && value !== undefined && value !== null && value !== '',
  );
  const measuredEmpty = measuredSectionEmpty(hasActiveFilters);
  const otherEmpty = otherSectionEmpty(hasActiveFilters, measuredTotal);

  const handleSearch = () => {
    updateFilter('q', searchInput);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch();
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">Test Runs</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">{total} run{total !== 1 ? 's' : ''}</p>
        </div>
        <Link href={`/projects/${pid}/test-runs/new`}>
          <Button size="sm" variant="cta">
            <Plus className="size-3.5" />
            New Test Run
          </Button>
        </Link>
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
        <h2 className="mb-3 text-sm font-semibold text-[var(--foreground)]">Filter test run</h2>
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-[var(--muted-foreground)]">Search</span>
            <div className="flex items-center gap-1.5">
              <Input
                placeholder="Search runs..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                className="h-8 w-44 text-sm"
              />
              <Button size="sm" variant="secondary" onClick={handleSearch} className="h-8 px-2">
                <Search className="size-3.5" />
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs text-[var(--muted-foreground)]">Status</span>
            <Select
              value={filters.status ?? ''}
              onValueChange={(v) => updateFilter('status', v || undefined)}
            >
              <SelectTrigger className="h-8 w-36 rounded-md text-sm">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FILTERS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {TEST_RUN_STATUS_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs text-[var(--muted-foreground)]">Mode</span>
            <Select
              value={filters.executionMode ?? ''}
              onValueChange={(v) => updateFilter('executionMode', (v || undefined) as 'manual' | 'automated' | undefined)}
            >
              <SelectTrigger className="h-8 w-36 rounded-md text-sm">
                <SelectValue placeholder="Mode" />
              </SelectTrigger>
              <SelectContent>
                {MODE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {suites.length > 1 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--muted-foreground)]">Suite</span>
              <Select
                value={filters.testSuiteId ? String(filters.testSuiteId) : ''}
                onValueChange={(v) => updateFilter('testSuiteId', v ? Number(v) : undefined)}
              >
                <SelectTrigger className="h-8 w-40 rounded-md text-sm">
                  <SelectValue placeholder="Suite" />
                </SelectTrigger>
                <SelectContent>
                  {suites.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-xs text-[var(--muted-foreground)]">Date range</span>
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                value={filters.from ?? ''}
                onChange={(e) => updateFilter('from', e.target.value || undefined)}
                className="h-8 w-36 text-sm"
                placeholder="From"
              />
              <Input
                type="date"
                value={filters.to ?? ''}
                onChange={(e) => updateFilter('to', e.target.value || undefined)}
                className="h-8 w-36 text-sm"
                placeholder="To"
              />
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-col justify-end gap-1">
              <span className="text-xs text-transparent">.</span>
              <Button size="sm" variant="ghost" onClick={clearFilters} className="h-8 text-xs text-[var(--muted-foreground)]">
                <X className="size-3" />
                Clear
              </Button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : (
        <>
          <section className="space-y-3" data-testid="measured-test-runs">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Measured test runs ({measuredTotal})</h2>
            <TestRunList
              key={`measured-${listVersion}`}
              runs={measuredRuns}
              projectId={pid}
              onDelete={(id) => setDeleteId(id)}
              onMeasurementSaved={() => { setListVersion((value) => value + 1); void load(filters, { silent: true }); }}
              emptyTitle={measuredEmpty.title}
              emptyDescription={measuredEmpty.description}
            />
          </section>
          <section className="space-y-3" data-testid="other-test-runs">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Other test runs ({otherTotal})</h2>
            <TestRunList
              key={`other-${listVersion}`}
              runs={runs}
              projectId={pid}
              onDelete={(id) => setDeleteId(id)}
              onMeasurementSaved={() => { setListVersion((value) => value + 1); void load(filters, { silent: true }); }}
              emptyTitle={otherEmpty.title}
              emptyDescription={otherEmpty.description}
            />
          </section>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button
                size="xs"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setFilters((prev) => ({ ...prev, page: page - 1 }))}
              >
                Previous
              </Button>
              <span className="text-xs text-[var(--muted-foreground)]">
                Page {page} of {pages}
              </span>
              <Button
                size="xs"
                variant="secondary"
                disabled={page >= pages}
                onClick={() => setFilters((prev) => ({ ...prev, page: page + 1 }))}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Test Run"
        description="This will permanently delete the test run and all its execution data. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
