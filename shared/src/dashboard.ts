export const DASHBOARD_LIMITS = {
  personal: 20,
  widgets: 30,
  name: 80,
  title: 120,
} as const;
export type DashboardBreakpoint = 'desktop' | 'tablet' | 'mobile';
export type WidgetViewKey =
  'number' | 'pie' | 'donut' | 'bar' | 'table' | 'line';
export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface DashboardWidget {
  id: string;
  metricKey: string;
  metricVersion: number;
  metricConfig: Record<string, unknown>;
  viewKey: WidgetViewKey;
  viewVersion: number;
  viewConfig: Record<string, unknown>;
  title: string;
  hidden: boolean;
  layouts: Record<DashboardBreakpoint, WidgetLayout>;
}
export type WidgetData =
  | { kind: 'scalar'; value: number | null; unit?: string }
  | {
      kind: 'category_series';
      categories: Array<{ key: string; label: string; value: number }>;
    }
  | { kind: 'tabular'; columns: string[]; rows: Record<string, unknown>[] }
  | { kind: 'time_series'; points: Array<{ at: string; value: number | null }> }
  | {
      kind: 'automation_report';
      report: import('./index').AutomationFailureRate;
      history?: import('./error-rate').ErrorRateHistory;
    }
  | { kind: 'test_coverage'; history: import('./test-coverage').TestCoverageHistory }
  | { kind: 'test_case_health'; summary: import('./test-case-health').TestCaseHealthSummary }
  | { kind: 'failure_trend'; series: import('./failure-trends').FailureTrendSeries }
  | { kind: 'recurring_failures'; ranking: import('./failure-trends').RecurringFailureRanking };
export type WidgetResult =
  | { status: 'ready'; data: WidgetData; fetchedAt: string }
  | {
      status: 'unavailable' | 'forbidden' | 'error';
      code: string;
      message: string;
    };
export interface WidgetCatalogEntry {
  metricKey: string;
  metricVersion: number;
  label: string;
  requiredScopes: string[];
  views: WidgetViewKey[];
  defaultWidget: Omit<DashboardWidget, 'id'>;
}
export interface ProjectDashboardDefinition {
  id: number;
  projectId: number;
  ownerUserId: number | null;
  kind: 'project_default' | 'personal';
  name: string;
  schemaVersion: number;
  revision: number;
  widgets: DashboardWidget[];
  capabilities: {
    canEdit: boolean;
    canDelete: boolean;
    canCopy: boolean;
    canReset: boolean;
  };
}
export interface DashboardList {
  dashboards: ProjectDashboardDefinition[];
  selectedDashboardId: number;
}
export interface SaveDashboard {
  expectedRevision: number;
  name: string;
  widgets: DashboardWidget[];
}
