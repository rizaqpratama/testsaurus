'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

interface SuggestInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Candidate values; filtered case-insensitively as the user types. */
  suggestions: string[];
  placeholder?: string;
  /** Fired on Enter when the dropdown has no highlighted choice to take. */
  onCommit?: () => void;
  className?: string;
  'aria-label'?: string;
}

/**
 * A text input that offers suggestions without restricting to them.
 *
 * Free text is always allowed: the search filters this feeds match values by
 * substring server-side, so accepting only known values would remove
 * capability rather than prevent mistakes.
 *
 * The keyboard behaviour mirrors the folder combobox in TestCaseForm — arrows
 * move a highlighted index clamped to the filtered list, Enter and Tab take the
 * highlighted item, Escape closes without changing the value.
 */
export default function SuggestInput({
  value,
  onChange,
  suggestions,
  placeholder,
  onCommit,
  className,
  'aria-label': ariaLabel,
}: SuggestInputProps) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const filtered = suggestions.filter((s) =>
    s.toLowerCase().includes(value.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open]);

  // Keep the highlight inside the list as it shrinks under typing.
  useEffect(() => {
    setHighlighted((prev) => (filtered.length === 0 ? 0 : Math.min(prev, filtered.length - 1)));
  }, [filtered.length]);

  const choose = (suggestion: string) => {
    onChange(suggestion);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (filtered.length === 0) return;
      setHighlighted((prev) =>
        e.key === 'ArrowDown'
          ? Math.min(prev + 1, filtered.length - 1)
          : Math.max(prev - 1, 0),
      );
      return;
    }

    if (e.key === 'Enter') {
      if (open && filtered[highlighted]) {
        e.preventDefault();
        choose(filtered[highlighted]);
        return;
      }
      // Nothing to take from the list — let the caller act on the typed text.
      if (onCommit) {
        e.preventDefault();
        onCommit();
      }
      return;
    }

    if (e.key === 'Tab' && open && filtered[highlighted]) {
      choose(filtered[highlighted]);
      return;
    }

    if (e.key === 'Escape') {
      // Stop the dialog hosting this input from closing too.
      e.stopPropagation();
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div className="flex h-8 w-full items-center rounded-md border border-[var(--border)] bg-[var(--background)] px-2 focus-within:border-[var(--accent)]">
        <input
          type="text"
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setHighlighted(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full bg-transparent text-xs outline-none text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]"
        />
        {suggestions.length > 0 && (
          <ChevronDown className="size-3 shrink-0 text-[var(--muted-foreground)]" />
        )}
      </div>

      {open && filtered.length > 0 && (
        <div className="absolute z-50 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--popover)] shadow-md">
          {filtered.map((s, i) => (
            <button
              key={s}
              type="button"
              onMouseEnter={() => setHighlighted(i)}
              onClick={() => choose(s)}
              className={cn(
                'block w-full truncate px-2.5 py-1.5 text-left text-xs text-[var(--foreground)] hover:bg-[var(--accent)]/10',
                i === highlighted && 'bg-[var(--accent)]/10',
              )}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
