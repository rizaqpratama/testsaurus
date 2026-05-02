'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TestRun } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import TestRunList from '@/components/test-runs/TestRunList';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

export default function TestRunsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);
  const router = useRouter();

  const [runs, setRuns] = useState<TestRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await testRunsApi.list(pid);
      setRuns(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [pid]);

  const handleDelete = async () => {
    if (!deleteId) return;
    await testRunsApi.remove(deleteId);
    setDeleteId(null);
    setRuns((prev) => prev.filter((r) => r.id !== deleteId));
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">Test Runs</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">{runs.length} run{runs.length !== 1 ? 's' : ''}</p>
        </div>
        <Link href={`/projects/${pid}/test-runs/new`}>
          <Button size="sm" variant="cta">
            <Plus className="size-3.5" />
            New Test Run
          </Button>
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : (
        <TestRunList runs={runs} projectId={pid} onDelete={(id) => setDeleteId(id)} />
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
