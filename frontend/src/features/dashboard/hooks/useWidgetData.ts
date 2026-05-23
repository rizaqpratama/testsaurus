'use client';

import useSWR from 'swr';
import type { DashboardWidget, WidgetData } from '../types';
import { fetchWidgetData } from './useDashboard';

function widgetDataKey(widgets: DashboardWidget[]): string {
  return widgets
    .filter((w) => w.enabled)
    .map((w) => `${w.id}:${w.widgetType}:${w.config.metric}`)
    .join('|');
}

export function useWidgetData(widgets: DashboardWidget[]) {
  const enabled = widgets.filter((w) => w.enabled);
  const key = enabled.length > 0 ? `dashboard-widget-data-${widgetDataKey(enabled)}` : null;

  const { data, error, isLoading, mutate } = useSWR(key, async () => {
    const req = enabled.map((w) => ({
      id: w.id,
      widgetType: w.widgetType,
      config: w.config,
    }));
    const res = await fetchWidgetData(req);
    return res;
  });

  const results: Record<string, WidgetData> = data?.results ?? {};
  const errors: Record<string, string> = data?.errors ?? {};

  return { results, errors, isLoading, mutate };
}