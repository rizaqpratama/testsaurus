'use client';
import { useId, useState } from 'react';
import type { ExecutionPeriod } from '@testsaurus/shared';
import type { MetricConfigEditorProps } from '../view-registry';

export default function FailureTrendConfigEditor({ config, onChange, ranking = false }: MetricConfigEditorProps & { ranking?: boolean }) {
  const id = useId();
  const period = config.period as ExecutionPeriod | undefined;
  const [from, setFrom] = useState(period?.kind === 'custom' ? period.from.slice(0, 16) : '');
  const [to, setTo] = useState(period?.kind === 'custom' ? period.to.slice(0, 16) : '');
  const [error, setError] = useState('');
  const custom = period?.kind === 'custom';
  const apply = () => {
    const start = new Date(`${from}:00Z`), end = new Date(`${to}:00Z`);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end.getTime() <= start.getTime() || end.getTime() - start.getTime() > 366 * 86_400_000) {
      setError('Choose an increasing UTC period of at most 366 days.');
      return;
    }
    setError('');
    onChange({ ...config, period: { kind: 'custom', from: start.toISOString(), to: end.toISOString() } });
  };
  return <div className="grid gap-3 text-sm">
    <label htmlFor={`${id}-period`} className="grid gap-1">Execution period
      <select id={`${id}-period`} className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" value={custom ? 'custom' : String(period?.days ?? 30)} onChange={(event) => {
        const value = event.target.value;
        if (value === 'custom') {
          const end = new Date(), start = new Date(end.getTime() - 30 * 86_400_000);
          setFrom(start.toISOString().slice(0, 16)); setTo(end.toISOString().slice(0, 16));
          onChange({ ...config, period: { kind: 'custom', from: start.toISOString(), to: end.toISOString() } });
        } else onChange({ ...config, period: { kind: 'last_days', days: Number(value) } });
      }}>
        {[7, 30, 90, 365].map((days) => <option key={days} value={days}>Last {days} days</option>)}
        <option value="custom">Custom UTC period</option>
      </select>
    </label>
    {custom && <div className="grid grid-cols-2 gap-2">
      <label className="grid gap-1">From (UTC, included)<input type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} className="min-w-0 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1" /></label>
      <label className="grid gap-1">To (UTC, excluded)<input type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} className="min-w-0 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1" /></label>
      <button type="button" onClick={apply} className="col-span-2 rounded-md border border-[var(--border)] px-3 py-2">Apply period to draft</button>
    </div>}
    {ranking && <label className="grid gap-1">Rank recurring failures by
      <select value={String(config.sortBy ?? 'failure_count')} onChange={(event) => onChange({ ...config, sortBy: event.target.value })} className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2">
        <option value="failure_count">Failure count</option><option value="failure_percentage">Failure percentage</option>
      </select>
    </label>}
    {error && <p role="alert" className="text-[var(--destructive)]">{error}</p>}
    <p className="text-xs text-[var(--muted-foreground)]">Uses completed automated scenario results in the selected period. Skipped results and Error Rate calculations are excluded.</p>
  </div>;
}
