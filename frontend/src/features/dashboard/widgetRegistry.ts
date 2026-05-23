import type { WidgetType } from './types';
import MetricCardWidget from './components/widgets/MetricCardWidget';
import DonutChartWidget from './components/widgets/DonutChartWidget';
import BarChartWidget from './components/widgets/BarChartWidget';
import TableWidget from './components/widgets/TableWidget';

export type WidgetProps = {
  data: unknown;
};

export const widgetRegistry: Record<WidgetType, React.ComponentType<WidgetProps>> = {
  metric_card: MetricCardWidget,
  donut_chart: DonutChartWidget,
  bar_chart: BarChartWidget,
  table: TableWidget,
};