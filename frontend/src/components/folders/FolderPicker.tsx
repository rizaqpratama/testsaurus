'use client';

import { useState, useEffect } from 'react';
import { foldersApi } from '@/lib/api/folders';
import type { Folder } from '@/types';
import Button from '@/components/ui/Button';

function flattenForPicker(folders: Folder[], depth: number): { folder: Folder; depth: number }[] {
  return folders.flatMap(f => [{ folder: f, depth }, ...flattenForPicker(f.children ?? [], depth + 1)]);
}

interface FolderPickerProps {
  projectId: number;
  saving: boolean;
  onConfirm: (folderId: number) => void;
  onCancel: () => void;
  excludeFolderId?: number;
}

export default function FolderPicker({
  projectId,
  saving,
  onConfirm,
  onCancel,
  excludeFolderId,
}: FolderPickerProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    foldersApi.getTree(projectId).then((r) => setFolders(r.data)).catch(() => {});
  }, [projectId]);

  const flat = flattenForPicker(folders, 0).filter((f) => f.folder.id !== excludeFolderId);

  return (
    <div className="flex flex-col gap-4">
      <div className="max-h-64 overflow-y-auto border border-[var(--border)] rounded-md">
        {flat.length === 0 ? (
          <p className="text-sm text-[var(--muted-foreground)] italic px-3 py-2">No folders available</p>
        ) : (
          flat.map(({ folder, depth }) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelected(folder.id)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-[var(--surface-300)] ${
                selected === folder.id ? 'bg-[var(--surface-300)]' : ''
              }`}
              style={{ paddingLeft: `${depth * 16 + 12}px` }}
            >
              <svg className={`w-4 h-4 shrink-0 ${selected === folder.id ? 'text-[#f54e00]' : 'text-[#c08532]'}`} fill="currentColor" viewBox="0 0 20 20">
                <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
              </svg>
              <span className="truncate">{folder.name}</span>
            </button>
          ))
        )}
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button onClick={() => selected !== null && onConfirm(selected)} disabled={selected === null || saving}>
          {saving ? 'Moving…' : 'Move'}
        </Button>
      </div>
    </div>
  );
}
