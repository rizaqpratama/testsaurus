import type { ReactNode } from 'react';

/** Keep the result and its denominator visible before users inspect the evidence. */
export default function MetricSummary({ title, context }: { title: ReactNode; context: ReactNode }) {
  return <div className="flex shrink-0 flex-col gap-1">
    <p className="text-sm font-medium leading-5 tabular-nums text-[var(--foreground)]">{title}</p>
    <p className="text-xs leading-4 text-[var(--muted-foreground)]">{context}</p>
  </div>;
}

export function metricPeriod(period: { from: string; to: string }) {
  const date = (value: string) => new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
  return `${date(period.from)} – ${date(period.to)} UTC`;
}
