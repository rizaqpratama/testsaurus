'use client';

import { useMemo, useState } from 'react';
import type { Folder, TestCase } from '@/types';

interface Props {
  folders: Folder[];
  testCases: TestCase[];
  selected: number[];
  onChange: (ids: number[]) => void;
}

function buildTree(folders: Folder[]): Folder[] {
  const map = new Map<number, Folder & { children: Folder[] }>();
  folders.forEach((f) => map.set(f.id, { ...f, children: [] }));
  const roots: Folder[] = [];
  map.forEach((f) => {
    if (f.parentId && map.has(f.parentId)) {
      map.get(f.parentId)!.children.push(f);
    } else {
      roots.push(f);
    }
  });
  return roots;
}

interface FolderGroupProps {
  folder: Folder & { children?: Folder[] };
  testCases: TestCase[];
  allTestCases: TestCase[];
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleFolder: (ids: number[]) => void;
  depth: number;
}

function FolderGroup({
  folder,
  testCases,
  allTestCases,
  selected,
  onToggle,
  onToggleFolder,
  depth,
}: FolderGroupProps) {
  const [expanded, setExpanded] = useState(true);
  const folderTcs = testCases.filter((tc) => tc.folderId === folder.id);
  const folderIds = folderTcs.map((tc) => tc.id);
  const allChecked = folderIds.length > 0 && folderIds.every((id) => selected.has(id));
  const someChecked = folderIds.some((id) => selected.has(id));

  if (folderTcs.length === 0 && (!folder.children || folder.children.length === 0)) {
    return null;
  }

  return (
    <div>
      <div
        className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer"
        style={{ paddingLeft: `${8 + depth * 16}px` }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`transition-transform ${expanded ? 'rotate-90' : ''}`}
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
        {folderIds.length > 0 && (
          <input
            type="checkbox"
            className="rounded border-gray-300 dark:border-gray-600"
            checked={allChecked}
            ref={(el) => { if (el) el.indeterminate = someChecked && !allChecked; }}
            onChange={() => onToggleFolder(folderIds)}
          />
        )}
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex-1 select-none" onClick={() => setExpanded((v) => !v)}>
          {folder.name}
        </span>
        {folderIds.length > 0 && (
          <span className="text-xs text-gray-400">{folderIds.filter((id) => selected.has(id)).length}/{folderIds.length}</span>
        )}
      </div>

      {expanded && (
        <div>
          {folderTcs.map((tc) => (
            <label
              key={tc.id}
              className="flex items-center gap-2 py-1 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded"
              style={{ paddingLeft: `${32 + depth * 16}px`, paddingRight: '8px' }}
            >
              <input
                type="checkbox"
                className="rounded border-gray-300 dark:border-gray-600"
                checked={selected.has(tc.id)}
                onChange={() => onToggle(tc.id)}
              />
              <span className="text-xs text-gray-400 font-mono">{tc.refId}</span>
              <span className="text-sm text-gray-700 dark:text-gray-300 truncate">{tc.title}</span>
            </label>
          ))}
          {(folder.children || []).map((child) => (
            <FolderGroup
              key={child.id}
              folder={child as Folder & { children?: Folder[] }}
              testCases={allTestCases}
              allTestCases={allTestCases}
              selected={selected}
              onToggle={onToggle}
              onToggleFolder={onToggleFolder}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function TestCaseSelector({ folders, testCases, selected, onChange }: Props) {
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const tree = useMemo(() => buildTree(folders), [folders]);

  const handleToggle = (id: number) => {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(Array.from(next));
  };

  const handleToggleFolder = (ids: number[]) => {
    const allSelected = ids.every((id) => selectedSet.has(id));
    const next = new Set(selectedSet);
    ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
    onChange(Array.from(next));
  };

  const handleSelectAll = () => {
    if (selected.length === testCases.length) {
      onChange([]);
    } else {
      onChange(testCases.map((tc) => tc.id));
    }
  };

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Test Cases</span>
        <button
          type="button"
          onClick={handleSelectAll}
          className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
        >
          {selected.length === testCases.length ? 'Deselect all' : 'Select all'}
        </button>
      </div>

      {testCases.length === 0 ? (
        <div className="p-4 text-sm text-gray-400 text-center">
          No test cases in this project yet.
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto p-1">
          {tree.map((folder) => (
            <FolderGroup
              key={folder.id}
              folder={folder as Folder & { children?: Folder[] }}
              testCases={testCases}
              allTestCases={testCases}
              selected={selectedSet}
              onToggle={handleToggle}
              onToggleFolder={handleToggleFolder}
              depth={0}
            />
          ))}
        </div>
      )}

      <div className="px-3 py-2 bg-gray-50 dark:bg-gray-700/50 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400">
        {selected.length} of {testCases.length} test cases selected
      </div>
    </div>
  );
}
