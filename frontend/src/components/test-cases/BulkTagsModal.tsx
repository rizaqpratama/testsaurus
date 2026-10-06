'use client';

import { useEffect, useState } from 'react';
import type { Tag } from '@/types';
import Button from '@/components/ui/Button';
import TagSelector from '@/components/ui/TagSelector';
import { tagsApi } from '@/lib/api/tags';
import { testCasesApi } from '@/lib/api/test-cases';
import { TAG_COLORS } from '@/lib/tag-colors';

export type BulkTagMode = 'replace' | 'append' | 'remove';

const MODES: { value: BulkTagMode; label: string; help: string; apply: string }[] = [
  {
    value: 'replace',
    label: 'Replace',
    help: 'Replaces every tag on the selected test cases. Choosing none clears them.',
    apply: 'Replace tags',
  },
  {
    value: 'append',
    label: 'Append',
    help: 'Adds these tags and keeps the ones already there.',
    apply: 'Add tags',
  },
  {
    value: 'remove',
    label: 'Remove',
    help: 'Removes these tags where they are present.',
    apply: 'Remove tags',
  },
];

interface BulkTagsModalProps {
  projectId: number;
  selectedIds: Set<number>;
  onCancel: () => void;
  onApplied: () => void;
}

export default function BulkTagsModal({ projectId, selectedIds, onCancel, onApplied }: BulkTagsModalProps) {
  const [mode, setMode] = useState<BulkTagMode>('replace');
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    tagsApi.listByProject(projectId).then((res) => {
      if (!cancelled) setTags(res.data);
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load tags');
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const modeInfo = MODES.find((option) => option.value === mode) ?? MODES[0];
  const needsTags = mode !== 'replace';
  const applyDisabled = saving || selectedIds.size === 0 || (needsTags && selectedTagIds.length === 0);

  const handleCreateTag = async (name: string) => {
    const color = TAG_COLORS[tags.length % TAG_COLORS.length];
    const res = await tagsApi.create(projectId, { name, color });
    const created = res.data;
    setTags((prev) => [...prev, created]);
    setSelectedTagIds((prev) => [...prev, created.id]);
    return created;
  };

  const handleApply = async () => {
    setSaving(true);
    setError(null);
    try {
      await testCasesApi.applyBulkTags(projectId, {
        testCaseIds: [...selectedIds],
        mode,
        tagIds: selectedTagIds,
      });
      onApplied();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update tags');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Tag operation" className="flex gap-2">
        {MODES.map((option) => {
          const selected = mode === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setMode(option.value)}
              className={
                selected
                  ? 'h-8 flex-1 rounded-md border border-[var(--accent)] bg-[var(--accent)]/10 px-2 text-sm font-medium text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40'
                  : 'h-8 flex-1 rounded-md border border-[var(--border)] bg-transparent px-2 text-sm text-[var(--foreground)] hover:bg-[var(--surface-300)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40'
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <p className="text-sm text-[var(--muted-foreground)]">{modeInfo.help}</p>

      <div className="[&_.absolute]:static">
        <TagSelector
          allTags={tags}
          selectedIds={selectedTagIds}
          onSelect={(id) => setSelectedTagIds((prev) => (prev.includes(id) ? prev : [...prev, id]))}
          onDeselect={(id) => setSelectedTagIds((prev) => prev.filter((tagId) => tagId !== id))}
          onCreate={handleCreateTag}
        />
      </div>

      {error && (
        <p className="rounded-lg bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button onClick={handleApply} disabled={applyDisabled}>
          {saving ? 'Updating…' : modeInfo.apply}
        </Button>
      </div>
    </div>
  );
}
