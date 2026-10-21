import CanonicalWidgetView from './views/CanonicalWidgetView';
import SnapshotPeriodEditor from './metrics/SnapshotPeriodEditor';
import HealthConfigEditor from './metrics/HealthConfigEditor';
import FilterPieConfigEditor from './metrics/FilterPieConfigEditor';
import FailureTrendConfigEditor from './metrics/FailureTrendConfigEditor';
import type { ComponentType } from 'react';
import type {
  DashboardWidget,
  WidgetData,
  WidgetViewKey,
} from '@testsaurus/shared';
export interface WidgetViewProps {
  widget: DashboardWidget;
  projectId: number;
  data: WidgetData;
}
/** Metric slices install real renderers here. Missing renderers preserve saved configuration. */
export const widgetViews: Partial<
  Record<WidgetViewKey, ComponentType<WidgetViewProps>>
> = {
  number: CanonicalWidgetView,
  line: CanonicalWidgetView,
  bar: CanonicalWidgetView,
  table: CanonicalWidgetView,
  pie: CanonicalWidgetView,
  donut: CanonicalWidgetView,
};

export interface MetricConfigEditorProps {
  config: Record<string, unknown>;
  projectId: number;
  onChange: (config: Record<string, unknown>) => void;
}
/** A metric supplies its editor independently of dashboard lifecycle and layout. */
export const metricConfigEditors: Record<
  string,
  ComponentType<MetricConfigEditorProps>
> = {
  test_case_filter_pie: FilterPieConfigEditor,
  automation_error_rate: SnapshotPeriodEditor,
  test_coverage: (props) => <SnapshotPeriodEditor {...props} metric="coverage" />,
  test_case_health_states: HealthConfigEditor,
  failure_trend_over_time: FailureTrendConfigEditor,
  recurring_failure_ranking: (props) => <FailureTrendConfigEditor {...props} ranking />,
};
