'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * A "?" button that opens a short explanation on click.
 *
 * Hand-rolled rather than Radix's Popover: this is used inside the search
 * Dialog, and nesting one focus trap inside another fights over focus and over
 * who handles Escape. The click-outside and Escape handling here mirror
 * SuggestInput, which already solves the same problem in the same dialog.
 */
export default function HelpPopover({
  label,
  children,
  className,
}: {
  /** Describes what is being explained, for screen readers. */
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);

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

  return (
    <span ref={containerRef} className={cn('relative inline-flex', className)}>
      <button
        type="button"
        aria-label={`What is ${label}?`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            // Without this the search dialog closes too, losing the query.
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className={cn(
          'inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[9px] leading-none transition-colors',
          open
            ? 'border-[var(--accent)] text-[var(--accent)]'
            : 'border-[var(--border-medium)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
        )}
      >
        ?
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute left-0 top-5 z-50 w-64 rounded-md border border-[var(--border)] bg-[var(--popover)] p-2.5 text-[11px] leading-relaxed text-[var(--muted-foreground)] shadow-md"
        >
          {children}
        </span>
      )}
    </span>
  );
}
