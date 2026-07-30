'use client';

import { useState } from 'react';
import type { FolderOption } from '@/lib/api/ai-chat';
import { foldersApi } from '@/lib/api/folders';

export default function FolderPickerCard({
  projectId,
  options,
  onSelect,
}: {
  projectId: number;
  options: FolderOption[];
  onSelect: (folder: FolderOption) => void;
}) {
  const [newFolderName, setNewFolderName] = useState('');
  const [creating, setCreating] = useState(false);

  async function handleCreateRootFolder() {
    const name = newFolderName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const res = await foldersApi.create(projectId, { name });
      const folder = res.data;
      onSelect({ id: folder.id, name: folder.name, depth: 0 });
      setNewFolderName('');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mt-1 w-full shrink-0 overflow-hidden rounded-xl border bg-[var(--surface-200)] text-sm border-[var(--border)]">
      <div className="border-b bg-[var(--card)] px-3 py-2 border-[var(--border)]">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">Select a folder</span>
      </div>
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--card)] px-2.5 py-2">
        <input
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleCreateRootFolder();
            }
          }}
          placeholder="New root folder name"
          className="flex-1 rounded-md border border-[var(--border)] bg-[var(--surface-200)] px-2 py-1.5 text-xs text-[var(--foreground)] outline-none focus:border-[var(--accent)]"
        />
        <button
          onClick={() => void handleCreateRootFolder()}
          disabled={!newFolderName.trim() || creating}
          className="rounded-md bg-[var(--accent)] px-2 py-1.5 text-xs font-medium text-[var(--card)] disabled:opacity-50"
        >
          {creating ? 'Creating…' : 'New'}
        </button>
      </div>
      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto p-2">
        {options.map((folder) => (
          <button
            key={folder.id}
            onClick={() => onSelect(folder)}
            className="flex items-center truncate rounded-lg border border-transparent px-3 py-4 text-left text-xs text-[var(--foreground)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-300)]"
            style={{ paddingLeft: `${12 + folder.depth * 16}px` }}
          >
            {folder.depth > 0 && <span className="mr-1 text-[var(--muted-foreground)]">{'└'}</span>}
            {folder.name}
          </button>
        ))}
      </div>
    </div>
  );
}
