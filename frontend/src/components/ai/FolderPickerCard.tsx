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
    <div className="mt-1 w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 text-sm dark:border-gray-700 dark:bg-gray-800/50">
      <div className="border-b border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900/50">
        <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Select a folder</span>
      </div>
      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto p-2">
        {options.map((folder) => (
          <button
            key={folder.id}
            onClick={() => onSelect(folder)}
            className="truncate rounded-lg border border-transparent px-3 py-1.5 text-left text-xs text-gray-700 transition-colors hover:border-gray-200 hover:bg-white dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-700"
            style={{ paddingLeft: `${12 + folder.depth * 16}px` }}
          >
            {folder.depth > 0 && <span className="mr-1 text-gray-300 dark:text-gray-600">{'└'}</span>}
            {folder.name}
          </button>
        ))}
      </div>
    </div>
  );
}
