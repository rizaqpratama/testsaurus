import { api } from './client';
import type {
  ApiResponse,
  DashboardList,
  ProjectDashboardDefinition,
  SaveDashboard,
  DashboardWidget,
  WidgetCatalogEntry,
  WidgetResult,
  TestCaseHealthConfig,
  TestCaseHealthPage,
  TestCaseHealthState,
} from '@testsaurus/shared';
const base = (projectId: number) => `/projects/${projectId}`;
export const dashboardsApi = {
  list: (p: number, signal?: AbortSignal) =>
    api.get<ApiResponse<DashboardList>>(`${base(p)}/dashboards`, { signal }),
  catalog: (p: number, signal?: AbortSignal) =>
    api.get<ApiResponse<WidgetCatalogEntry[]>>(
      `${base(p)}/dashboard/widget-catalog`,
      { signal },
    ),
  create: (p: number, name: string, sourceDashboardId?: number) =>
    api.post<
      ApiResponse<ProjectDashboardDefinition & { omittedWidgetCount: number }>
    >(`${base(p)}/dashboards`, { name, sourceDashboardId }),
  save: (p: number, id: number, data: SaveDashboard) =>
    api.put<ApiResponse<ProjectDashboardDefinition>>(
      `${base(p)}/dashboards/${id}`,
      data,
    ),
  reset: (p: number, id: number, expectedRevision: number) =>
    api.post<
      ApiResponse<ProjectDashboardDefinition & { omittedWidgetCount: number }>
    >(`${base(p)}/dashboards/${id}/reset`, { expectedRevision }),
  remove: (p: number, id: number, expectedRevision: number) =>
    api.delete<ApiResponse<{ selectedDashboardId: number }>>(
      `${base(p)}/dashboards/${id}?expectedRevision=${expectedRevision}`,
    ),
  select: (p: number, dashboardId: number) =>
    api.put<ApiResponse<{ dashboardId: number }>>(
      `${base(p)}/dashboard-preference`,
      { dashboardId },
    ),
  data: (p: number, widgets: DashboardWidget[], signal?: AbortSignal) =>
    api.post<ApiResponse<Record<string, WidgetResult>>>(
      `${base(p)}/dashboard/widgets/data`,
      { widgets },
      { signal },
    ),
  healthScenarios: (p: number, options: {
    config: TestCaseHealthConfig;
    state: TestCaseHealthState;
    search: string;
    page: number;
    limit: number;
    evaluatedAt: string;
  }, signal?: AbortSignal) => {
    const query = new URLSearchParams({
      state: options.state,
      search: options.search,
      page: String(options.page),
      limit: String(options.limit),
      historyWindowSize: String(options.config.historyWindowSize),
      recencyDays: String(options.config.recencyDays),
      evaluatedAt: options.evaluatedAt,
    });
    return api.get<ApiResponse<TestCaseHealthPage>>(
      `${base(p)}/dashboard/test-case-health/scenarios?${query}`,
      { signal },
    );
  },
};
