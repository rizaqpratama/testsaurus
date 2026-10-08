'use client';
import type { MetricConfigEditorProps } from '../view-registry';
import { TEST_CASE_HEALTH_DEFAULTS, TEST_CASE_HEALTH_LIMITS } from '@testsaurus/shared';

export default function HealthConfigEditor({ config, onChange }: MetricConfigEditorProps) {
  const window = Number(config.historyWindowSize ?? TEST_CASE_HEALTH_DEFAULTS.historyWindowSize);
  const days = Number(config.recencyDays ?? TEST_CASE_HEALTH_DEFAULTS.recencyDays);
  return <div className="grid gap-3">
    <label className="grid gap-1 text-sm text-[var(--foreground)]">
      Recent qualifying results per scenario
      <input className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" type="number" min={1} max={TEST_CASE_HEALTH_LIMITS.historyWindowSize} value={window} onChange={(event) => onChange({ ...config, historyWindowSize: Number(event.target.value) })} />
    </label>
    <label className="grid gap-1 text-sm text-[var(--foreground)]">
      Look back (days)
      <input className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" type="number" min={1} max={TEST_CASE_HEALTH_LIMITS.recencyDays} value={days} onChange={(event) => onChange({ ...config, recencyDays: Number(event.target.value) })} />
    </label>
    <p className="text-xs text-[var(--muted-foreground)]">Only completed automated builds within this period count. Passed, failed, and errored results determine the state; skipped results are shown separately.</p>
  </div>;
}
