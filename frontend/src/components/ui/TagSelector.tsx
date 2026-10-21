'use client';

import { useState, useRef, useEffect } from 'react';
import type { Tag } from '@/types';
import { cn } from '@/lib/cn';

interface TagSelectorProps {
  allTags: Tag[];
  selectedIds: number[];
  onSelect: (id: number) => void;
  onDeselect: (id: number) => void;
  /**
   * Omit in read-only contexts such as filtering, where inventing a tag that
   * nothing is labelled with can only ever produce an empty result set.
   */
  onCreate?: (name: string) => Promise<Tag>;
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
  const canCreate = !!onCreate && query.trim().length > 0 && !exactMatch;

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
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setQuery('');
    }
  };

  const handleCreate = async () => {
    const name = query.trim();
    if (!name || creating || !onCreate) return;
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
      <div
        className="flex flex-wrap gap-1.5 min-h-[34px] px-2 py-1.5 border border-[var(--border)] rounded-lg cursor-text bg-transparent focus-within:border-[var(--accent)] focus-within:shadow-[rgba(0,0,0,0.1)_0px_4px_12px]"
        onClick={() => setOpen(true)}
      >
        {selectedTags.map((tag) => (
          <span
            key={tag.id}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-[var(--foreground)] shrink-0"
            style={{ backgroundColor: tag.color || 'var(--surface-400)' }}
          >
            {tag.name}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDeselect(tag.id); }}
              className="leading-none hover:opacity-70 text-[var(--foreground)]"
            >
              ×
            </button>
          </span>
        ))}

        <input
          aria-label="Tags"
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={selectedTags.length === 0 ? 'Add tags...' : ''}
          className="flex-1 min-w-20 text-sm bg-transparent outline-none text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]"
        />
      </div>

      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--popover)] shadow-[rgba(0,0,0,0.14)_0px_28px_70px,rgba(0,0,0,0.1)_0px_14px_32px]">
          {filtered.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => toggleTag(tag)}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--surface-300)] text-left text-[var(--foreground)]"
            >
              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tag.color || 'var(--surface-400)' }} />
              <span className="flex-1 text-sm">{tag.name}</span>
              {selectedIds.includes(tag.id) && (
                <svg className="w-4 h-4 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
              className="w-full flex items-center gap-2 px-3 py-2 text-left border-t border-[var(--border)] hover:bg-[var(--surface-300)] disabled:opacity-50 text-[var(--foreground)]"
            >
              <svg className="w-4 h-4 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm text-[var(--accent)]">
                {creating ? 'Creating...' : `Create "${query.trim()}"`}
              </span>
            </button>
          )}

          {filtered.length === 0 && !canCreate && (
            <p className="px-3 py-2 text-sm text-[var(--muted-foreground)]">No tags found</p>
          )}
        </div>
      )}
    </div>
  );
}
