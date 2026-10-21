'use client';
import type { WidgetViewProps } from '../view-registry';
import DistributionChart from '../views/DistributionChart';
import { chartLabel, chartLabelMode } from '../views/chart-labels';
import { pieSegmentColor } from './filter-pie';

export default function FilterPieView({ widget, data }: WidgetViewProps) {
  if (data.kind !== 'category_series') return null;
  const segments = data.categories.map((category, index) => ({ ...category, count: category.value, color: pieSegmentColor(index) }));
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <p className="flex items-baseline gap-2"><span className="text-2xl font-normal tabular-nums">{total.toLocaleString()}</span><span className="text-xs text-[var(--muted-foreground)]">total across segments</span></p>
    <div className="flex min-h-0 flex-1 flex-wrap items-center gap-4">
      <div className="flex min-h-[160px] min-w-0 flex-1 basis-[180px]">
        {total > 0 ? <DistributionChart segments={segments} donut={false} labelMode={chartLabelMode(widget)} ariaLabel={`${widget.title}: ${total.toLocaleString()} test cases across segments`} />
          : <div role="status" className="flex min-h-[160px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--canvas-soft)] p-4 text-center">
            <p className="text-sm">No matching test cases</p>
            <p className="text-xs text-[var(--muted-foreground)]">Try adjusting the segment filters.</p>
          </div>}
      </div>
      <ul aria-label="Segment counts and percentages" className="flex min-w-0 flex-1 basis-[180px] flex-col gap-3">
        {segments.map(segment => <li key={segment.key} className="flex min-w-0 items-start gap-2 text-xs">
          <span className="mt-1 size-2 shrink-0 rounded-full" style={{ backgroundColor: segment.color }} aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words">{segment.label}</span>
          <span className="shrink-0 tabular-nums">{segment.count.toLocaleString()}</span>
          <span className="w-12 shrink-0 text-right tabular-nums text-[var(--muted-foreground)]">{total ? chartLabel(segment.count, total, 'percentage') : '0%'}</span>
        </li>)}
      </ul>
    </div>
  </div>;
}
