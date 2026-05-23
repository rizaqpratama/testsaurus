'use client';

import type { MetricCardData } from '../../types';
import type { WidgetProps } from '../../widgetRegistry';

export default function MetricCardWidget({ data }: WidgetProps) {
  const metric = data as MetricCardData;
  if (!metric) return null;

  const trendArrow =
    metric.trend?.direction === 'up'
      ? '↑'
      : metric.trend?.direction === 'down'
        ? '↓'
        : '→';

  const trendColor =
    metric.trend?.direction === 'up'
      ? 'text-[var(--semantic-success)]'
      : metric.trend?.direction === 'down'
        ? 'text-[var(--semantic-error)]'
        : 'text-[var(--muted)]';

  return (
    <div className="flex flex-col justify-center h-full gap-1">
      <span className="text-[var(--display-lg)] font-semibold text-[var(--ink)] tabular-nums">
        {metric.value.toLocaleString()}
      </span>
      {metric.label && (
        <span className="text-[var(--caption)] text-[var(--muted)]">{metric.label}</span>
      )}
      {metric.trend && (
        <div className="flex items-center gap-1 mt-1">
          <span
            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[var(--caption)] font-medium ${trendColor} bg-[var(--surface-strong)]`}
          >
            <span>{trendArrow}</span>
            {metric.trend.percentage != null && (
              <span>{Math.abs(metric.trend.percentage)}%</span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}