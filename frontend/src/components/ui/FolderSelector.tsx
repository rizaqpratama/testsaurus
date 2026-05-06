'use client';

import { useState, useRef, useEffect } from 'react';
import type { Folder } from '@/types';
import { cn } from '@/lib/cn';

interface FolderSelectorProps {
  folders: Folder[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

export default function FolderSelector({ folders, selectedId, onSelect }: FolderSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedFolder = folders.find((f) => f.id === selectedId);
  const filtered = folders.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <div
        className="flex items-center min-h-[34px] px-2 py-1.5 border border-[var(--border)] rounded-lg cursor-text bg-transparent focus-within:border-[var(--accent)] focus-within:shadow-[rgba(0,0,0,0.1)_0px_4px_12px] min-w-[140px]"
        onClick={() => setOpen(true)}
      >
        <span className="flex-1 text-xs text-[var(--foreground)] truncate">
          {selectedFolder ? selectedFolder.name : <span className="text-[var(--muted-foreground)]">All folders</span>}
        </span>
        <svg className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>

      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--popover)] shadow-[rgba(0,0,0,0.14)_0px_28px_70px,rgba(0,0,0,0.1)_0px_14px_32px]">
          <div className="p-1.5 border-b border-[var(--border)]">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search folders..."
              className="w-full text-xs bg-transparent outline-none text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]"
            />
          </div>

          <button
            type="button"
            onClick={() => { onSelect(null); setOpen(false); setQuery(''); }}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[var(--surface-300)] text-[var(--foreground)]',
              !selectedId && 'bg-[var(--surface-300)]'
            )}
          >
            <span className="flex-1">All folders</span>
            {!selectedId && (
              <svg className="w-3 h-3 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            )}
          </button>

          {filtered.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => { onSelect(folder.id); setOpen(false); setQuery(''); }}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[var(--surface-300)] text-[var(--foreground)]',
                selectedId === folder.id && 'bg-[var(--surface-300)]'
              )}
            >
              <span className="flex-1 truncate">{folder.name}</span>
              {selectedId === folder.id && (
                <svg className="w-3 h-3 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}

          {filtered.length === 0 && (
            <p className="px-3 py-2 text-xs text-[var(--muted-foreground)]">No folders found</p>
          )}
        </div>
      )}
    </div>
  );
}