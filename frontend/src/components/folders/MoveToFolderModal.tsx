'use client';

import { useState, useEffect } from 'react';
import type { Folder } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';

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
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Select a destination folder{itemType === 'folder' ? ' (or move to root)' : ''}.
      </p>

      {loading ? (
        <div className="py-8 text-center text-sm text-gray-400">Loading folders…</div>
      ) : (
        <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
          {canSelectRoot && (
            <button
              type="button"
              onClick={() => setSelectedId('root')}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors ${
                selectedId === 'root'
                  ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400'
                  : 'text-gray-700 dark:text-gray-300'
              }`}
            >
              <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              <span className="font-medium">Root (no parent)</span>
            </button>
          )}

          {folders.length === 0 && !canSelectRoot && (
            <div className="py-6 text-center text-sm text-gray-400">No folders available.</div>
          )}

          {folders.map(({ folder, depth, excluded }) => (
            <button
              key={folder.id}
              type="button"
              disabled={excluded}
              onClick={() => !excluded && setSelectedId(folder.id)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                excluded
                  ? 'opacity-40 cursor-not-allowed text-gray-400 dark:text-gray-600'
                  : selectedId === folder.id
                  ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400'
                  : 'hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
              }`}
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <svg
                className={`w-4 h-4 shrink-0 ${selectedId === folder.id ? 'text-indigo-400' : 'text-amber-400'}`}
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

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 text-sm rounded-md border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={selectedId === null || saving}
          className="px-3 py-1.5 text-sm rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? 'Moving…' : 'Move here'}
        </button>
      </div>
    </div>
  );
}
