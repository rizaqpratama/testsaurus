import type { ComponentType } from 'react';
import type {
  DashboardWidget,
  WidgetData,
  WidgetViewKey,
} from '@testsaurus/shared';
export interface WidgetViewProps {
  widget: DashboardWidget;
  data: WidgetData;
}
/** Metric slices install real renderers here. Missing renderers preserve saved configuration. */
export const widgetViews: Partial<
  Record<WidgetViewKey, ComponentType<WidgetViewProps>>
> = {};

export interface MetricConfigEditorProps {
  config: Record<string, unknown>;
  projectId: number;
  onChange: (config: Record<string, unknown>) => void;
}
/** A metric supplies its editor independently of dashboard lifecycle and layout. */
export const metricConfigEditors: Record<
  string,
  ComponentType<MetricConfigEditorProps>
> = {};
