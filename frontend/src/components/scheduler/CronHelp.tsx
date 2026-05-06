'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';

const EXAMPLES = [
  { label: 'Every hour', value: '0 * * * *' },
  { label: 'Every 6 hours', value: '0 */6 * * *' },
  { label: 'Daily at 2:00 AM', value: '0 2 * * *' },
  { label: 'Daily at 11:30 PM', value: '30 23 * * *' },
  { label: 'Weekly on Sunday at 3:00 AM', value: '0 3 * * 0' },
  { label: 'Every Monday at 9:00 AM', value: '0 9 * * 1' },
];

export default function CronHelp({ onSelect }: { onSelect?: (value: string) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="text-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-[var(--primary)] hover:underline underline-offset-2"
      >
        {open ? 'Hide' : 'Show'} cron examples
      </button>
      {open && (
        <div className="mt-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
          <p className="mb-2 text-[var(--body-sm)] text-[var(--muted)]">
            Format: <code className="text-[var(--ink)]">minute hour day month weekday</code>
          </p>
          <div className="space-y-1">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.value}
                type="button"
                onClick={() => onSelect?.(ex.value)}
                className={cn(
                  'flex w-full items-center justify-between rounded px-2 py-1 text-left text-sm transition-colors',
                  onSelect ? 'hover:bg-[var(--surface-strong)] cursor-pointer' : 'cursor-default'
                )}
              >
                <span className="text-[var(--body)]">{ex.label}</span>
                <code className="text-[var(--ink)] font-mono text-xs">{ex.value}</code>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
