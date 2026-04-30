'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/store';
import { promptTemplatesApi, PromptVersionSummary } from '@/lib/api/prompt-templates';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Spinner } from '@/components/ui/Spinner';

export default function AdminPromptsPage() {
  const router = useRouter();
  const { currentUser, userReady } = useAppStore();
  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  const [versions, setVersions] = useState<PromptVersionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activating, setActivating] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [cloneTargetId, setCloneTargetId] = useState<number | null>(null);
  const [cloneLabel, setCloneLabel] = useState('');
  const [cloning, setCloning] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await promptTemplatesApi.listVersions();
      setVersions(res.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load versions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) { router.replace('/'); return; }
    load();
  }, [isSuperAdmin, router, userReady, load]);

  async function handleActivate(id: number) {
    setActivating(id);
    setError(null);
    try {
      await promptTemplatesApi.activateVersion(id);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to activate version');
    } finally {
      setActivating(null);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      await promptTemplatesApi.deleteVersion(id);
      setVersions((prev) => prev.filter((v) => v.id !== id));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete version');
    } finally {
      setDeleting(null);
    }
  }

  async function handleClone() {
    if (!cloneTargetId || !cloneLabel.trim()) return;
    setCloning(true);
    setError(null);
    try {
      await promptTemplatesApi.cloneVersion(cloneTargetId, cloneLabel.trim());
      setCloneTargetId(null);
      setCloneLabel('');
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to clone version');
    } finally {
      setCloning(false);
    }
  }

  const activeVersion = versions.find((v) => v.isActive);

  if (loading) return <div className="p-8"><Spinner /></div>;

  return (
    <div className="max-w-3xl mx-auto p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Prompt Versions</h1>
        {activeVersion && (
          <button
            onClick={() => { setCloneTargetId(activeVersion.id); setCloneLabel(''); }}
            className="text-sm px-3 py-1.5 rounded bg-brand-600 text-white hover:bg-brand-700"
          >
            Clone active
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-destructive/10 border border-destructive/30 text-destructive text-sm">
          {error}
        </div>
      )}

      <div className="border border-border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted border-b border-border">
            <tr>
              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground uppercase">Label</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground uppercase">Status</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground uppercase">Blocks</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground uppercase">Created</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {versions.map((v) => (
              <tr key={v.id} className="bg-background">
                <td className="px-4 py-3 font-medium text-foreground">{v.label}</td>
                <td className="px-4 py-3">
                  {v.isActive ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground">
                      Inactive
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-muted-foreground">{v.blockCount}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {new Date(v.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <Link
                      href={`/admin/prompts/${v.id}`}
                      className="text-xs text-brand-600 dark:text-brand-400 hover:underline"
                    >
                      Edit
                    </Link>
                    {!v.isActive && (
                      <>
                        <button
                          onClick={() => handleActivate(v.id)}
                          disabled={activating === v.id}
                          className="text-xs text-brand-600 dark:text-brand-400 hover:underline disabled:opacity-50"
                        >
                          {activating === v.id ? 'Activating…' : 'Activate'}
                        </button>
                        <button
                          onClick={() => setDeleting(v.id)}
                          className="text-xs text-destructive hover:underline"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {cloneTargetId !== null && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-6 w-80 shadow-xl">
            <h2 className="text-base font-semibold text-foreground mb-4">Clone version</h2>
            <input
              autoFocus
              type="text"
              placeholder="New version label"
              value={cloneLabel}
              onChange={(e) => setCloneLabel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleClone()}
              className="w-full px-3 py-1.5 rounded border border-border bg-background text-foreground text-sm mb-4 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCloneTargetId(null)}
                className="text-sm px-3 py-1.5 rounded border border-border text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={handleClone}
                disabled={cloning || !cloneLabel.trim()}
                className="text-sm px-3 py-1.5 rounded bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {cloning ? 'Cloning…' : 'Clone'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete version"
        description="This version and all its blocks will be permanently deleted."
        confirmLabel="Delete"
        onConfirm={() => deleting !== null && handleDelete(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
