'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { parseSteps } from '@/lib/gherkin';

const STATUS_BADGE_VARIANT: Record<string, string> = {
  draft: 'default',
  active: 'secondary',
  deprecated: 'outline',
};

const PRIORITY_BADGE_VARIANT: Record<string, string> = {
  low: 'default',
  medium: 'secondary',
  high: 'outline',
  critical: 'destructive',
};

export default function EmbeddedScenariosPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);
  const router = useRouter();

  const [scenarios, setScenarios] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await testCasesApi.listEmbedded(pid);
      setScenarios(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [pid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scenarios;
    return scenarios.filter((s) => s.title.toLowerCase().includes(q));
  }, [scenarios, search]);

  const handleDelete = async () => {
    if (!deleteId) return;
    await testCasesApi.delete(deleteId);
    setDeleteId(null);
    setScenarios((prev) => prev.filter((s) => s.id !== deleteId));
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-[var(--primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
            </svg>
            <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">Embedded Scenarios</h1>
          </div>
          <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
            Reusable step sequences callable via <code className="rounded-[var(--rounded-xs)] bg-[var(--surface-strong)] px-1 font-mono text-[var(--caption)] text-[var(--ink)]">When call("name")</code>
          </p>
        </div>
        <Link href={`/projects/${pid}/embedded-scenarios/new`}>
          <Button size="sm" variant="cta">
            <Plus className="size-3.5" />
            New Embedded Scenario
          </Button>
        </Link>
      </div>

      {!loading && scenarios.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name…"
            className="w-full pl-7 pr-7 py-1.5 text-[var(--caption)] rounded-md border border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--body)] placeholder-[var(--muted-soft)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : scenarios.length === 0 ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--surface-card)] py-20 text-center text-[var(--muted)]">
          <svg className="w-10 h-10 mx-auto mb-3 text-[var(--border-medium)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
          <p className="text-[var(--body-md)] font-medium text-[var(--ink)]">No embedded scenarios yet</p>
          <p className="mt-1 text-[var(--caption)]">Create one to start reusing step sequences across test cases</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--surface-card)] py-20 text-center text-[var(--muted)]">
          <Search className="w-10 h-10 mx-auto mb-3 text-[var(--border-medium)]" />
          <p className="text-[var(--body-md)] font-medium text-[var(--ink)]">No results</p>
          <p className="mt-1 text-[var(--caption)]">No embedded scenarios match &ldquo;{search.trim()}&rdquo;</p>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-[var(--hairline)] overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
          {filtered.map((s) => {
            const stepCount = s.content ? parseSteps(s.content).length : 0;
            return (
              <div
                key={s.id}
                className="group flex cursor-pointer items-center gap-4 px-4 py-3 hover:bg-[var(--canvas-soft)]"
                onClick={() => router.push(`/projects/${pid}/embedded-scenarios/${s.id}`)}
              >
                <svg className="w-4 h-4 shrink-0 text-[var(--primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[var(--caption)] text-[var(--muted)]">{s.refId}</span>
                    <span className="truncate text-[var(--body-md)] font-medium text-[var(--ink)]">{s.title}</span>
                  </div>
                  {stepCount > 0 && (
                    <span className="text-[var(--caption)] text-[var(--muted)]">{stepCount} step{stepCount !== 1 ? 's' : ''}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={STATUS_BADGE_VARIANT[s.status] as any}>{s.status}</Badge>
                  <Badge variant={PRIORITY_BADGE_VARIANT[s.priority] as any}>{s.priority}</Badge>
                  <button
                    type="button"
                    className="rounded-[var(--rounded-sm)] p-1 text-[var(--muted)] opacity-0 transition-opacity hover:text-[var(--semantic-error)] group-hover:opacity-100"
                    onClick={(e) => { e.stopPropagation(); setDeleteId(s.id); }}
                    title="Delete"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Embedded Scenario"
        description="This will permanently delete the embedded scenario. Any test cases that call it will show it as missing."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
