import { api } from '@/lib/api/client';
import type {
  Dashboard,
  PutDashboardRequest,
  GetDashboardResponse,
  PutDashboardResponse,
  GetWidgetDataRequest,
  GetWidgetDataResponse,
  GetWidgetCatalogResponse,
} from '../types';

export async function fetchDashboard(): Promise<Dashboard> {
  const res = await api.get<GetDashboardResponse>('/dashboard');
  return res.dashboard;
}

export async function saveDashboard(data: PutDashboardRequest): Promise<Dashboard> {
  const res = await api.put<PutDashboardResponse>('/dashboard', data);
  return res.dashboard;
}

export async function fetchWidgetData(
  widgets: GetWidgetDataRequest['widgets'],
): Promise<GetWidgetDataResponse> {
  return api.post<GetWidgetDataResponse>('/dashboard/widgets/data', { widgets });
}

export async function fetchWidgetCatalog(): Promise<GetWidgetCatalogResponse> {
  return api.get<GetWidgetCatalogResponse>('/dashboard/widget-catalog');
}

export async function resetDashboard(): Promise<Dashboard> {
  const res = await api.post<GetDashboardResponse>('/dashboard/reset', {});
  return res.dashboard;
}