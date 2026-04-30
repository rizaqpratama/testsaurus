'use client';

import { useState, useRef, useEffect } from 'react';
import type { Tag } from '@/types';

interface TagSelectorProps {
  allTags: Tag[];
  selectedIds: number[];
  onSelect: (id: number) => void;
  onDeselect: (id: number) => void;
  onCreate: (name: string) => Promise<Tag>;
}

export default function TagSelector({ allTags, selectedIds, onSelect, onDeselect, onCreate }: TagSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedTags = allTags.filter((t) => selectedIds.includes(t.id));
  const filtered = allTags.filter((t) => t.name.toLowerCase().includes(query.toLowerCase()));
  const exactMatch = allTags.some((t) => t.name.toLowerCase() === query.trim().toLowerCase());
  const canCreate = query.trim().length > 0 && !exactMatch;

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

  const handleKeyDown = async (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (canCreate) {
        await handleCreate();
      } else if (filtered.length === 1) {
        toggleTag(filtered[0]);
      }
    }
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  const handleCreate = async () => {
    const name = query.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      await onCreate(name);
      setQuery('');
    } finally {
      setCreating(false);
    }
  };

  const toggleTag = (tag: Tag) => {
    if (selectedIds.includes(tag.id)) onDeselect(tag.id);
    else onSelect(tag.id);
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Field — chips + inline input */}
      <div
        className="flex flex-wrap gap-1.5 min-h-[38px] px-2 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg cursor-text bg-white dark:bg-gray-800 focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-indigo-500"
        onClick={() => setOpen(true)}
      >
        {selectedTags.map((tag) => (
          <span
            key={tag.id}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-white shrink-0"
            style={{ backgroundColor: tag.color }}
          >
            {tag.name}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDeselect(tag.id); }}
              className="leading-none hover:opacity-70"
              data-testid={`tag-remove-${tag.id}`}
              aria-label={`Remove tag ${tag.name}`}
            >
              ×
            </button>
          </span>
        ))}

        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={selectedTags.length === 0 ? 'Add labels...' : ''}
          className="flex-1 min-w-24 text-sm bg-transparent outline-none text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500"
        />
      </div>

      {/* Dropdown */}
      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg">
          {filtered.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => toggleTag(tag)}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800 text-left"
              data-testid={`tag-option-${tag.id}`}
            >
              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
              <span className="flex-1 text-sm text-gray-800 dark:text-gray-200">{tag.name}</span>
              {selectedIds.includes(tag.id) && (
                <svg className="w-4 h-4 text-indigo-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}

          {canCreate && (
            <button
              type="button"
              onClick={handleCreate}
              disabled={creating}
              className="w-full flex items-center gap-2 px-3 py-2 text-left border-t border-gray-100 dark:border-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 disabled:opacity-50"
              data-testid="tag-create"
            >
              <svg className="w-4 h-4 text-indigo-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm text-indigo-600 dark:text-indigo-400">
                {creating ? 'Creating...' : `Create "${query.trim()}"`}
              </span>
            </button>
          )}

          {filtered.length === 0 && !canCreate && (
            <p className="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">No labels found</p>
          )}
        </div>
      )}
    </div>
  );
}
