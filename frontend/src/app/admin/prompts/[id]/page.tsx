'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/store';
import { promptTemplatesApi, PromptVersionDetail, PromptBlockSummary } from '@/lib/api/prompt-templates';
import { Spinner } from '@/components/ui/Spinner';

export default function AdminPromptDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { currentUser, userReady } = useAppStore();
  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  const [version, setVersion] = useState<PromptVersionDetail | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState<number | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) { router.replace('/'); return; }
    promptTemplatesApi.getVersion(Number(id))
      .then((res) => {
        setVersion(res.data);
        const initial: Record<number, string> = {};
        for (const b of res.data.blocks) initial[b.id] = b.content;
        setDrafts(initial);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load version'))
      .finally(() => setLoading(false));
  }, [id, isSuperAdmin, router, userReady]);

  async function handleSave(block: PromptBlockSummary) {
    setSaving(block.id);
    setError(null);
    try {
      await promptTemplatesApi.updateBlock(Number(id), block.id, drafts[block.id] ?? block.content);
      setSaved(block.id);
      setTimeout(() => setSaved(null), 2000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save block');
    } finally {
      setSaving(null);
    }
  }

  if (loading) return <div className="p-8"><Spinner /></div>;

  if (!version) return (
    <div className="p-8 text-muted-foreground">Version not found.</div>
  );

  return (
    <div className="max-w-3xl mx-auto p-8">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/admin/prompts" className="text-sm text-muted-foreground hover:text-foreground">
          ← Prompts
        </Link>
        <span className="text-muted-foreground">/</span>
        <span className="text-sm font-semibold text-foreground">{version.label}</span>
        {version.isActive && (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
            Active
          </span>
        )}
      </div>

      {error && (
        <div className="mb-4 px-3 py-2 rounded bg-destructive/10 border border-destructive/30 text-destructive text-sm">
          {error}
        </div>
      )}

      <div className="space-y-6">
        {version.blocks.map((block) => (
          <div key={block.id} className="border border-border rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-muted border-b border-border flex items-center justify-between">
              <span className="text-xs font-mono font-semibold text-foreground">{block.key}</span>
              <div className="flex items-center gap-2">
                {saved === block.id && (
                  <span className="text-xs text-green-600 dark:text-green-400">Saved</span>
                )}
                <button
                  onClick={() => handleSave(block)}
                  disabled={saving === block.id || drafts[block.id] === block.content}
                  className="text-xs px-2.5 py-1 rounded bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {saving === block.id ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
            <textarea
              value={drafts[block.id] ?? block.content}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [block.id]: e.target.value }))}
              rows={Math.max(6, (drafts[block.id] ?? block.content).split('\n').length + 2)}
              className="w-full px-4 py-3 font-mono text-sm bg-background text-foreground focus:outline-none resize-y"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
