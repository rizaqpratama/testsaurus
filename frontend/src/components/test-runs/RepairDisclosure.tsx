'use client';

import type { ReactNode, Ref } from 'react';
import { ChevronDown } from 'lucide-react';

/** Native disclosures keep detailed evidence available without overwhelming the result. */
export function RepairDisclosure({ title, children, count, detailsRef, id }: { title: string; children: ReactNode; count?: number; detailsRef?: Ref<HTMLDetailsElement>; id?: string }) {
  return <details ref={detailsRef} id={id} className="group/disclosure min-w-0 rounded-[var(--rounded-md)] border border-[var(--hairline)]">
    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-[var(--rounded-md)] p-3 text-sm font-medium text-[var(--foreground)] outline-none hover:bg-[var(--canvas-soft)] focus-visible:ring-2 focus-visible:ring-[var(--ring)] [&::-webkit-details-marker]:hidden">
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/disclosure:rotate-180 motion-reduce:transition-none" />
      <span className="min-w-0 flex-1">{title}</span>
      {count !== undefined && <span className="text-xs tabular-nums text-[var(--muted-foreground)]">{count}</span>}
    </summary>
    <div className="min-w-0 border-t border-[var(--hairline)] p-3">{children}</div>
  </details>;
}
