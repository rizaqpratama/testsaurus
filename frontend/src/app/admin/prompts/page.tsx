'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/store';
import { promptTemplatesApi, PromptVersionSummary } from '@/lib/api/prompt-templates';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';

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
    <div className="max-w-6xl mx-auto p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-[var(--foreground)]">Prompt Versions</h1>
        {activeVersion && (
          <Button variant="cta" size="sm" onClick={() => { setCloneTargetId(activeVersion.id); setCloneLabel(''); }}>
            Clone active
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-[var(--destructive)]/10 text-[var(--destructive)] text-sm">
          {error}
        </div>
      )}

      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[var(--surface-100)] border-b border-[var(--border)]">
            <tr>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Label</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Status</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Blocks</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Created</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {versions.map((v) => (
              <tr key={v.id} className="bg-[var(--surface-card)]">
                <td className="px-4 py-3 font-medium text-[var(--foreground)]">{v.label}</td>
                <td className="px-4 py-3">
                  {v.isActive ? (
                    <span className="inline-flex items-center rounded px-2 py-0.5 text-[13px] font-medium bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]">
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[13px] font-medium bg-[var(--surface-strong)] text-[var(--muted)]">
                      Inactive
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">{v.blockCount}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">
                  {new Date(v.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <Link
                      href={`/admin/prompts/${v.id}`}
                      className="text-[13px] text-[var(--accent)] hover:underline"
                    >
                      Edit
                    </Link>
                    {!v.isActive && (
                      <>
                        <button
                          onClick={() => handleActivate(v.id)}
                          disabled={activating === v.id}
                          className="text-[13px] text-[var(--accent)] hover:underline disabled:opacity-50"
                        >
                          {activating === v.id ? 'Activating…' : 'Activate'}
                        </button>
                        <button
                          onClick={() => setDeleting(v.id)}
                          className="text-[13px] text-[var(--destructive)] hover:underline"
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

      <Modal
        open={cloneTargetId !== null}
        onClose={() => setCloneTargetId(null)}
        title="Clone version"
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <Input
            label="New version label"
            autoFocus
            type="text"
            placeholder="e.g. v2-improved"
            value={cloneLabel}
            onChange={(e) => setCloneLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleClone()}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCloneTargetId(null)}>
              Cancel
            </Button>
            <Button
              variant="cta"
              size="sm"
              onClick={handleClone}
              disabled={cloning || !cloneLabel.trim()}
            >
              {cloning ? 'Cloning…' : 'Clone'}
            </Button>
          </div>
        </div>
      </Modal>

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
