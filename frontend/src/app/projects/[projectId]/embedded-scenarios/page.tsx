'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TestCase } from '@/types';
import { testCasesApi } from '@/lib/api/test-cases';
import Spinner from '@/components/ui/Spinner';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { parseSteps } from '@/lib/gherkin';

const STATUS_COLORS: Record<string, string> = {
  draft: '#94a3b8',
  active: '#22c55e',
  deprecated: '#f97316',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#94a3b8',
  medium: '#3b82f6',
  high: '#f59e0b',
  critical: '#ef4444',
};

export default function EmbeddedScenariosPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);
  const router = useRouter();

  const [scenarios, setScenarios] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<number | null>(null);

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

  const handleDelete = async () => {
    if (!deleteId) return;
    await testCasesApi.delete(deleteId);
    setDeleteId(null);
    setScenarios((prev) => prev.filter((s) => s.id !== deleteId));
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-violet-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
            <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Embedded Scenarios</h1>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            Reusable step sequences callable via <code className="font-mono text-xs bg-gray-100 dark:bg-gray-800 px-1 rounded">When call("name")</code>
          </p>
        </div>
        <Link href={`/projects/${pid}/embedded-scenarios/new`}>
          <Button size="sm">
            <Plus className="size-3.5" />
            New Embedded Scenario
          </Button>
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : scenarios.length === 0 ? (
        <div className="text-center py-20 text-gray-400 dark:text-gray-500 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
          <svg className="w-10 h-10 mx-auto mb-3 text-gray-300 dark:text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <p className="text-sm font-medium">No embedded scenarios yet</p>
          <p className="text-xs mt-1">Create one to start reusing step sequences across test cases</p>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden bg-white dark:bg-gray-900">
          {scenarios.map((s) => {
            const stepCount = s.content ? parseSteps(s.content).length : 0;
            return (
              <div
                key={s.id}
                className="flex items-center gap-4 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer group"
                onClick={() => router.push(`/projects/${pid}/embedded-scenarios/${s.id}`)}
              >
                <svg className="w-4 h-4 shrink-0 text-violet-400 dark:text-violet-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-gray-400 dark:text-gray-500">{s.refId}</span>
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{s.title}</span>
                  </div>
                  {stepCount > 0 && (
                    <span className="text-xs text-gray-400 dark:text-gray-500">{stepCount} step{stepCount !== 1 ? 's' : ''}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge label={s.status} color={STATUS_COLORS[s.status]} />
                  <Badge label={s.priority} color={PRIORITY_COLORS[s.priority]} />
                  <button
                    type="button"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-opacity"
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
