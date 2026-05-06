'use client';

import type { FolderOption } from '@/lib/api/ai-chat';

export default function FolderPickerCard({
  options,
  onSelect,
}: {
  options: FolderOption[];
  onSelect: (folder: FolderOption) => void;
}) {
  return (
    <div className="mt-1 w-full overflow-hidden rounded-xl border bg-[var(--surface-200)] text-sm border-[var(--border)]">
      <div className="border-b bg-[var(--card)] px-3 py-2 border-[var(--border)]">
        <span className="text-xs font-medium text-[var(--muted-foreground)]">Select a folder</span>
      </div>
      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto p-2">
        {options.map((folder) => (
          <button
            key={folder.id}
            onClick={() => onSelect(folder)}
            className="truncate rounded-lg border border-transparent px-3 py-1.5 text-left text-xs text-[var(--foreground)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-300)]"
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
