// Widget layout (react-grid-layout compatible)
export type DashboardLayoutItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

// Widget config with filters
export type DashboardWidgetConfig = {
  metric: MetricKey;
  filters?: {
    projectId?: string;
    moduleId?: string;
    tags?: string[];
    ownerId?: string;
    teamId?: string;
    dateRange?: { from?: string; to?: string };
  };
};

// Widget type enum
export type WidgetType = "metric_card" | "donut_chart" | "bar_chart" | "table";

// Metric key enum
export type MetricKey =
  | "test_case_count"
  | "automation_status_distribution"
  | "unmaintained_test_case_count"
  | "coverage_gap_count"
  | "test_cases_by_module"
  | "upcoming_sprint_impact"
  | "top_failed_search_queries";

// Full widget
export type DashboardWidget = {
  id: string;
  dashboardId: string;
  widgetType: WidgetType;
  title: string;
  config: DashboardWidgetConfig;
  layout: DashboardLayoutItem;
  enabled: boolean;
};

// Full dashboard
export type Dashboard = {
  id: string;
  name: string;
  isDefault: boolean;
  widgets: DashboardWidget[];
};

// Widget data response types
export type ChartSegment = { label: string; value: number };

export type MetricCardData = {
  type: "metric_card";
  value: number;
  label?: string;
  trend?: { direction: "up" | "down" | "flat"; percentage?: number };
};

export type DonutChartData = {
  type: "donut_chart";
  segments: ChartSegment[];
};

export type BarChartData = {
  type: "bar_chart";
  categories: ChartSegment[];
};

export type TableData = {
  type: "table";
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, unknown>>;
};

export type WidgetData = MetricCardData | DonutChartData | BarChartData | TableData;

// API request/response types
export type GetDashboardResponse = { dashboard: Dashboard };

export type PutDashboardRequest = {
  dashboardId: string;
  widgets: Array<{
    id: string;
    title: string;
    widgetType: WidgetType;
    config: DashboardWidgetConfig;
    layout: DashboardLayoutItem;
    enabled: boolean;
  }>;
};

export type PutDashboardResponse = { dashboard: Dashboard };

export type GetWidgetDataRequest = {
  widgets: Array<{
    id: string;
    widgetType: WidgetType;
    config: DashboardWidgetConfig;
  }>;
};

export type GetWidgetDataResponse = {
  results: Record<string, WidgetData>;
  errors?: Record<string, string>;
};

export type GetWidgetCatalogResponse = {
  categories: Array<{
    key: string;
    label: string;
    widgets: Array<{
      metric: MetricKey;
      defaultTitle: string;
      widgetType: WidgetType;
      defaultSize: { w: number; h: number };
      supportedWidgetTypes: WidgetType[];
    }>;
  }>;
};
