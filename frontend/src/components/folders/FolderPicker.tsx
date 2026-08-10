'use client';

import { useState, useEffect, useCallback } from 'react';
import { FolderPlus } from 'lucide-react';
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
  /** Defaults describe the move flow, this component's original and most common use. */
  confirmLabel?: string;
  busyLabel?: string;
  /** Offers an inline "new folder" row, created under whatever is currently picked. */
  allowCreate?: boolean;
  /**
   * Suite for a folder created with nothing picked. Subfolders don't need it —
   * the backend inherits the suite from `parentId`.
   */
  testSuiteId?: number;
}

export default function FolderPicker({
  projectId,
  saving,
  onConfirm,
  onCancel,
  excludeFolderId,
  confirmLabel = 'Move',
  busyLabel = 'Moving…',
  allowCreate = false,
  testSuiteId,
}: FolderPickerProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  const loadFolders = useCallback(
    () => foldersApi.getTree(projectId).then((r) => setFolders(r.data)),
    [projectId],
  );

  useEffect(() => {
    loadFolders().catch(() => {});
  }, [loadFolders]);

  const flat = flattenForPicker(folders, 0).filter((f) => f.folder.id !== excludeFolderId);
  const selectedName = flat.find((f) => f.folder.id === selected)?.folder.name;

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreateBusy(true);
    setCreateError('');
    try {
      const res = await foldersApi.create(projectId, {
        name,
        parentId: selected ?? undefined,
        testSuiteId: selected === null ? testSuiteId : undefined,
      });
      await loadFolders();
      // Selecting it is the whole point — the user made it to put something there.
      setSelected(res.data.id);
      setCreating(false);
      setNewName('');
    } catch (err: any) {
      setCreateError(err?.message || 'Could not create the folder.');
    } finally {
      setCreateBusy(false);
    }
  };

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
              <svg className={`w-4 h-4 shrink-0 ${selected === folder.id ? 'text-[var(--accent)]' : 'text-[var(--gold)]'}`} fill="currentColor" viewBox="0 0 20 20">
                <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
              </svg>
              <span className="truncate">{folder.name}</span>
            </button>
          ))
        )}
      </div>

      {allowCreate && (
        <div className="flex flex-col gap-2">
          {creating ? (
            <>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreate(); } }}
                  placeholder="New folder name"
                  aria-label="New folder name"
                  className="flex-1 min-w-0 px-2 py-1 text-sm bg-[var(--surface-200)] border border-[var(--border)] rounded-md text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCreate}
                  disabled={createBusy || !newName.trim()}
                >
                  {createBusy ? 'Creating…' : 'Create'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => { setCreating(false); setNewName(''); setCreateError(''); }}
                  disabled={createBusy}
                >
                  Cancel
                </Button>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {selectedName ? `Created inside "${selectedName}".` : 'Created as a root folder.'}
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={() => { setCreating(true); setCreateError(''); }}
              className="flex items-center gap-1.5 self-start text-xs text-[var(--accent)] hover:underline"
            >
              <FolderPlus className="size-3.5" />
              New folder{selectedName ? ` inside "${selectedName}"` : ' at the root'}
            </button>
          )}
          {createError && <p className="text-sm text-[var(--destructive)]">{createError}</p>}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button onClick={() => selected !== null && onConfirm(selected)} disabled={selected === null || saving}>
          {saving ? busyLabel : confirmLabel}
        </Button>
      </div>
    </div>
  );
}
