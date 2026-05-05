'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/store';
import { promptTemplatesApi, PromptVersionDetail, PromptBlockSummary } from '@/lib/api/prompt-templates';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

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
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    promptTemplatesApi
      .getVersion(Number(id))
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

  if (!version) {
    return <div className="p-8 text-[var(--muted-foreground)]">Version not found.</div>;
  }

  return (
    <div className="mx-auto max-w-6xl p-8">
      <div className="mb-6 flex items-center gap-3">
        <Link href="/admin/prompts" className="text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
          {'<- Prompts'}
        </Link>
        <span className="text-[var(--muted-foreground)]">/</span>
        <span className="text-sm font-semibold text-[var(--foreground)]">{version.label}</span>
        {version.isActive && (
          <span className="inline-flex items-center rounded px-2 py-0.5 text-[13px] font-medium bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]">
            Active
          </span>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </div>
      )}

      <div className="space-y-6">
        {version.blocks.map((block) => (
          <div key={block.id} className="overflow-hidden rounded-lg border border-[var(--border)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-100)] px-4 py-2">
              <span className="text-[13px] font-mono font-semibold text-[var(--foreground)]">{block.key}</span>
              <div className="flex items-center gap-2">
                {saved === block.id && <span className="text-[13px] text-[var(--semantic-success)]">Saved</span>}
                <Button
                  variant="cta"
                  size="xs"
                  onClick={() => handleSave(block)}
                  disabled={saving === block.id || drafts[block.id] === block.content}
                >
                  {saving === block.id ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </div>
            <textarea
              value={drafts[block.id] ?? block.content}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [block.id]: e.target.value }))}
              rows={Math.max(6, (drafts[block.id] ?? block.content).split('\n').length + 2)}
              className="w-full resize-y bg-[var(--surface-card)] px-4 py-3 font-mono text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/20"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
