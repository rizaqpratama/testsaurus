import type { DashboardWidget } from '@testsaurus/shared';

export type ChartLabelMode = 'none' | 'number' | 'percentage';

export function chartLabelMode(widget: DashboardWidget): ChartLabelMode {
  const value = widget.viewConfig?.chartLabelMode;
  return value === 'number' || value === 'percentage' ? value : 'none';
}

export function chartLabel(count: number, total: number, mode: ChartLabelMode): string {
  if (mode === 'number') return count.toLocaleString();
  if (mode === 'percentage') return total > 0 ? `${(count / total * 100).toFixed(1)}%` : '—';
  return '';
}
