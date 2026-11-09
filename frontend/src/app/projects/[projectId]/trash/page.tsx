'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Search, Trash2 } from 'lucide-react';
import { TEST_CASE_TRASH_RETENTION_DAYS, type TestCaseTrashRemoval, type TrashedTestCase } from '@testsaurus/shared';
import { testCasesApi } from '@/lib/api/test-cases';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import RestoreScopeDialog from '@/components/test-cases/RestoreScopeDialog';
import { useToastStore } from '@/store/toasts';

const PAGE_SIZE = 25;

export default function TrashPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);
  const [items, setItems] = useState<TrashedTestCase[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scopeReview, setScopeReview] = useState<{ removals: TestCaseTrashRemoval[]; labels: Record<number, string> }>({
    removals: [], labels: {},
  });
  const push = useToastStore((state) => state.push);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await testCasesApi.listTrash(pid, { q: query, page, limit: PAGE_SIZE });
      setItems(res.data.items);
      setTotal(res.data.total);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the Trash.');
    } finally {
      setLoading(false);
    }
  }, [pid, query, page]);

  useEffect(() => { void load(); }, [load]);

  // Debounce typing so each keystroke is not a request.
  useEffect(() => {
    const timer = setTimeout(() => { setPage(1); setQuery(search.trim()); }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)));

  const restore = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    setBusy(true);
    try {
      const res = await testCasesApi.restore(pid, { ids });
      const labels = Object.fromEntries(items.map((item) => [item.id, `${item.refId} · ${item.title}`]));
      const moved = res.data.restored.filter((entry) => entry.folderResult !== 'original');
      push({
        message: `${res.data.restored.length} test case${res.data.restored.length === 1 ? '' : 's'} restored${
          moved.length ? ` (${moved.filter((m) => m.folderResult === 'root').length} to the project root, folder no longer exists)` : ''
        }.`,
      });
      setSelected(new Set());
      setScopeReview({ removals: res.data.pendingScope, labels });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const purge = async () => {
    setBusy(true);
    try {
      const res = await testCasesApi.purge(pid, [...selected]);
      push({ message: `${res.data.count} test case${res.data.count === 1 ? '' : 's'} permanently deleted.` });
      setSelected(new Set());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Permanent delete failed.');
    } finally {
      setBusy(false);
      setConfirmPurge(false);
    }
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div>
        <div className="flex items-center gap-2">
          <Trash2 className="size-5 text-[var(--primary)]" aria-hidden="true" />
          <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">Trash</h1>
        </div>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Deleted test cases stay here for {TEST_CASE_TRASH_RETENTION_DAYS} days, then are removed for good. Past test run
          results keep their content either way. Cases deleted before this feature existed are not in Trash; restore them from a project backup.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-[var(--muted-foreground)]" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deleted test cases"
            className="w-full pl-8"
            aria-label="Search deleted test cases"
          />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[var(--body-sm)] text-[var(--muted-foreground)]">{selected.size} selected</span>
          <Button size="sm" variant="outline" onClick={restore} disabled={busy || selected.size === 0} data-testid="trash-restore">
            Restore
          </Button>
          <Button size="sm" variant="destructive" onClick={() => setConfirmPurge(true)} disabled={busy || selected.size === 0} data-testid="trash-purge">
            Delete permanently
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
          {error}
        </div>
      )}

      {loading && !items.length ? (
        <div className="flex justify-center py-12"><Spinner /></div>
      ) : items.length === 0 ? (
        <EmptyState
          title={query ? 'No deleted test cases match your search' : 'Trash is empty'}
          description={query ? undefined : 'Deleted test cases show up here so you can restore them.'}
        />
      ) : (
        <div className="overflow-hidden rounded-[var(--rounded-md)] border border-[var(--border)]">
          <table className="w-full text-left text-[var(--body-sm)]">
            <thead className="bg-[var(--surface-100)] text-[var(--muted-foreground)]">
              <tr>
                <th className="w-10 px-3 py-2">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" />
                </th>
                <th className="px-3 py-2 font-medium">Test case</th>
                <th className="px-3 py-2 font-medium">Folder</th>
                <th className="px-3 py-2 font-medium">Deleted</th>
                <th className="px-3 py-2 font-medium">Time left</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-[var(--border)]" data-testid="trash-row">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(item.id)}
                      onChange={() => toggle(item.id)}
                      aria-label={`Select ${item.refId}`}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-medium text-[var(--ink)]">{item.refId}</span>{' '}
                    <span className="text-[var(--body)]">{item.title}</span>
                    {item.isEmbedded && <span className="ml-2 text-[var(--muted-foreground)]">embedded</span>}
                  </td>
                  <td className="px-3 py-2 text-[var(--muted-foreground)]">{item.folderPath.join(' / ') || 'Project root'}</td>
                  <td className="px-3 py-2 text-[var(--muted-foreground)]">{new Date(item.deletedAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2 text-[var(--muted-foreground)]">
                    {item.daysRemaining} day{item.daysRemaining === 1 ? '' : 's'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2 text-[var(--body-sm)] text-[var(--muted-foreground)]">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span>Page {page} of {pageCount}</span>
          <Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmPurge}
        title={`Permanently delete ${selected.size} test case${selected.size === 1 ? '' : 's'}?`}
        description="They cannot be restored afterwards. Past test run results keep their content."
        confirmLabel="Delete permanently"
        loading={busy}
        onConfirm={purge}
        onCancel={() => setConfirmPurge(false)}
      />

      <RestoreScopeDialog
        projectId={pid}
        removals={scopeReview.removals}
        caseLabels={scopeReview.labels}
        onClose={() => setScopeReview({ removals: [], labels: {} })}
      />
    </div>
  );
}
