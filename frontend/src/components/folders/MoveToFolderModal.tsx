'use client';

import { useState, useEffect } from 'react';
import type { Folder } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import Button from '@/components/ui/Button';

export interface MoveItemPayload {
  itemType: 'folder' | 'test-case';
  itemId: number;
  projectId: number;
  /** For folder moves: the folder being moved (exclude self + descendants from picker) */
  excludeFolderId?: number;
}

interface FlatFolder {
  folder: Folder;
  depth: number;
  excluded: boolean;
}

function flattenTree(
  folders: Folder[],
  depth: number,
  excludeFolderId: number | undefined,
  inExcluded: boolean,
): FlatFolder[] {
  const result: FlatFolder[] = [];
  for (const f of folders) {
    const excluded = inExcluded || f.id === excludeFolderId;
    result.push({ folder: f, depth, excluded });
    if (f.children?.length) {
      result.push(...flattenTree(f.children, depth + 1, excludeFolderId, excluded));
    }
  }
  return result;
}

interface Props {
  payload: MoveItemPayload;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function MoveToFolderModal({ payload, onSuccess, onCancel }: Props) {
  const { itemType, itemId, projectId, excludeFolderId } = payload;
  const [folders, setFolders] = useState<FlatFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | 'root' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    foldersApi.getTree(projectId).then((res) => {
      setFolders(flattenTree(res.data, 0, excludeFolderId, false));
      setLoading(false);
    });
  }, [projectId, excludeFolderId]);

  const handleConfirm = async () => {
    if (selectedId === null) return;
    setSaving(true);
    setError('');
    try {
      if (itemType === 'test-case') {
        if (typeof selectedId !== 'number') return;
        await testCasesApi.update(itemId, { folderId: selectedId });
      } else {
        const parentId = selectedId === 'root' ? null : selectedId;
        await foldersApi.update(projectId, itemId, { parentId: parentId ?? undefined });
      }
      onSuccess();
    } catch {
      setError('Move failed. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const canSelectRoot = itemType === 'folder';

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-[var(--muted-foreground)]">
        Select a destination folder{itemType === 'folder' ? ' (or move to root)' : ''}.
      </p>

      {loading ? (
        <div className="py-8 text-center text-sm text-[var(--muted-foreground)]">Loading folders…</div>
      ) : (
        <div className="border border-[var(--border)] rounded-md overflow-hidden max-h-72 overflow-y-auto">
          {canSelectRoot && (
            <button
              type="button"
              onClick={() => setSelectedId('root')}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                selectedId === 'root'
                  ? 'bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'text-[var(--foreground)] hover:bg-[var(--surface-300)]'
              }`}
            >
              <svg className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              <span className="font-medium">Root (no parent)</span>
            </button>
          )}

          {folders.length === 0 && !canSelectRoot && (
            <div className="py-6 text-center text-sm text-[var(--muted-foreground)]">No folders available.</div>
          )}

          {folders.map(({ folder, depth, excluded }) => (
            <button
              key={folder.id}
              type="button"
              disabled={excluded}
              onClick={() => !excluded && setSelectedId(folder.id)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                excluded
                  ? 'opacity-40 cursor-not-allowed text-[var(--muted-foreground)]'
                  : selectedId === folder.id
                  ? 'bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'hover:bg-[var(--surface-300)] text-[var(--foreground)]'
              }`}
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <svg
                className={`w-4 h-4 shrink-0 ${selectedId === folder.id ? 'text-[var(--accent)]' : 'text-[var(--gold)]'}`}
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
              </svg>
              <span className="truncate">{folder.name}</span>
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-[var(--destructive)]">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="cta"
          size="sm"
          onClick={handleConfirm}
          disabled={selectedId === null || saving}
        >
          {saving ? 'Moving…' : 'Move here'}
        </Button>
      </div>
    </div>
  );
}
