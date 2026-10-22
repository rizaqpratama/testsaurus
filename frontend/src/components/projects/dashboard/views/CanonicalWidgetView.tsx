'use client';
import type { WidgetViewProps } from '../view-registry';
import { NumberValue, NumericSeries, DataTable } from './NumericViews';
import ErrorRateView from '../metrics/ErrorRateView';
import CoverageView from '../metrics/CoverageView';
import HealthView from '../metrics/HealthView';
import FilterPieView from '../metrics/FilterPieView';
import { FailureTrendView, RecurringFailuresView } from '../metrics/FailureTrendsView';
import { chartLabelMode } from './chart-labels';
/** Canonical result adapters keep view choice separate from the metric's query and definition. */
export default function CanonicalWidgetView({
  widget,
  data,
  projectId,
}: WidgetViewProps) {
  if (data.kind === 'category_series' && widget.metricKey === 'test_case_filter_pie' && widget.viewKey === 'pie')
    return <FilterPieView widget={widget} data={data} projectId={projectId} />;
  if (data.kind === 'automation_report' && data.history)
    return (
      <ErrorRateView
        projectId={projectId}
        history={data.history}
        widget={widget}
      />
    );
  if (data.kind === 'test_coverage')
    return <CoverageView projectId={projectId} history={data.history} widget={widget} />;
  if (data.kind === 'test_case_health')
    return <HealthView projectId={projectId} summary={data.summary} widget={widget} />;
  if (data.kind === 'failure_trend')
    return <FailureTrendView projectId={projectId} series={data.series} widget={widget} />;
  if (data.kind === 'recurring_failures')
    return <RecurringFailuresView projectId={projectId} ranking={data.ranking} widget={widget} />;
  if (data.kind === 'scalar' && widget.viewKey === 'number')
    return <NumberValue value={data.value} unit={data.unit} />;
  if (data.kind === 'tabular' && widget.viewKey === 'table')
    return (
      <DataTable
        headers={data.columns}
        rows={data.rows.map((row, i) => ({
          key: i,
          cells: data.columns.map((k) => String(row[k] ?? '—')),
        }))}
      />
    );
  if (data.kind === 'time_series' && data.points.length) {
    if (widget.viewKey === 'table')
      return (
        <DataTable
          headers={['Timestamp', 'Value']}
          rows={data.points.map((p, i) => ({
            key: i,
            cells: [p.at, p.value ?? 'Unavailable'],
          }))}
        />
      );
    if (widget.viewKey === 'line' || widget.viewKey === 'bar')
      return (
        <NumericSeries
          points={data.points}
          from={data.points[0].at}
          to={data.points[data.points.length - 1].at}
          variant={widget.viewKey}
          labelMode={chartLabelMode(widget)}
        />
      );
  }
  return <p role="status">This result is unavailable in the selected view.</p>;
}
