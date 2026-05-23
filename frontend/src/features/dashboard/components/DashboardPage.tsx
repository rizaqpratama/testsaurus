'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Dashboard, DashboardWidget, DashboardLayoutItem } from '../types';
import { fetchDashboard, saveDashboard, resetDashboard } from '../hooks/useDashboard';
import { useWidgetData } from '../hooks/useWidgetData';
import DashboardGrid from './DashboardGrid';
import WidgetPicker from './WidgetPicker';
import WidgetConfigPanel from './WidgetConfigPanel';

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [isConfigPanelOpen, setIsConfigPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const { results, errors, isLoading: widgetDataLoading } = useWidgetData(
    dashboard?.widgets ?? [],
  );

  useEffect(() => {
    fetchDashboard()
      .then(setDashboard)
      .catch(() => {});
  }, []);

  const handleLayoutChange = useCallback(
    (newLayout: DashboardLayoutItem[]) => {
      if (!dashboard || !editMode) return;
      setDashboard({
        ...dashboard,
        widgets: dashboard.widgets.map((w) => {
          const layoutItem = newLayout.find((l) => l.i === w.id);
          if (!layoutItem) return w;
          return { ...w, layout: { i: layoutItem.i, x: layoutItem.x, y: layoutItem.y, w: layoutItem.w, h: layoutItem.h } };
        }),
      });
    },
    [dashboard, editMode],
  );

  const handleSave = useCallback(async () => {
    if (!dashboard) return;
    setSaving(true);
    try {
      const saved = await saveDashboard({
        dashboardId: dashboard.id,
        widgets: dashboard.widgets.map((w) => ({
          id: w.id,
          title: w.title,
          widgetType: w.widgetType,
          config: w.config,
          layout: w.layout,
          enabled: w.enabled,
        })),
      });
      setDashboard(saved);
      setEditMode(false);
    } catch {
      // TODO: show toast
    } finally {
      setSaving(false);
    }
  }, [dashboard]);

  const handleReset = useCallback(async () => {
    try {
      const reset = await resetDashboard();
      setDashboard(reset);
      setEditMode(false);
    } catch {
      // TODO: show toast
    }
  }, []);

  const handleAddWidget = useCallback(
    (widget: DashboardWidget) => {
      if (!dashboard) return;
      setDashboard({ ...dashboard, widgets: [...dashboard.widgets, widget] });
      setIsDrawerOpen(false);
    },
    [dashboard],
  );

  const handleRemoveWidget = useCallback(
    (widgetId: string) => {
      if (!dashboard) return;
      setDashboard({
        ...dashboard,
        widgets: dashboard.widgets.filter((w) => w.id !== widgetId),
      });
      if (selectedWidgetId === widgetId) {
        setSelectedWidgetId(null);
        setIsConfigPanelOpen(false);
      }
    },
    [dashboard, selectedWidgetId],
  );

  const handleOpenConfig = useCallback((widgetId: string) => {
    setSelectedWidgetId(widgetId);
    setIsConfigPanelOpen(true);
  }, []);

  const handleConfigClose = useCallback(() => {
    setIsConfigPanelOpen(false);
    setSelectedWidgetId(null);
  }, []);

  const handleConfigSave = useCallback(
    (widgetId: string, updates: Partial<DashboardWidget>) => {
      if (!dashboard) return;
      setDashboard({
        ...dashboard,
        widgets: dashboard.widgets.map((w) => (w.id === widgetId ? { ...w, ...updates } : w)),
      });
      setIsConfigPanelOpen(false);
      setSelectedWidgetId(null);
    },
    [dashboard],
  );

  if (!dashboard) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-[var(--muted)] text-[var(--body-sm)]">Loading dashboard…</div>
      </div>
    );
  }

  const selectedWidget = dashboard.widgets.find((w) => w.id === selectedWidgetId) ?? null;

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-[var(--display-md)] font-semibold text-[var(--ink)]">Dashboard</h1>
        <div className="flex items-center gap-3">
          {editMode ? (
            <>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded-md bg-[var(--primary)] text-[var(--on-primary)] text-[var(--body-sm)] font-medium hover:bg-[var(--primary-active)] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                onClick={handleReset}
                className="px-4 py-2 rounded-md text-[var(--body)] text-[var(--body-sm)] border border-[var(--hairline)] hover:bg-[var(--surface-strong)]"
              >
                Reset
              </button>
              <button
                onClick={() => setEditMode(false)}
                className="px-4 py-2 rounded-md text-[var(--muted)] text-[var(--body-sm)] hover:text-[var(--ink)]"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setEditMode(true)}
                className="px-4 py-2 rounded-md text-[var(--body)] text-[var(--body-sm)] border border-[var(--hairline)] hover:bg-[var(--surface-strong)]"
              >
                Edit
              </button>
            </>
          )}
          {editMode && (
            <button
              onClick={() => setIsDrawerOpen(true)}
              className="px-4 py-2 rounded-md bg-[var(--primary)] text-[var(--on-primary)] text-[var(--body-sm)] font-medium hover:bg-[var(--primary-active)]"
            >
              + Add Widget
            </button>
          )}
        </div>
      </div>

      <DashboardGrid
        widgets={dashboard.widgets}
        editMode={editMode}
        widgetResults={results}
        widgetErrors={errors}
        widgetDataLoading={widgetDataLoading}
        onLayoutChange={handleLayoutChange}
        onOpenConfig={handleOpenConfig}
        onRemoveWidget={handleRemoveWidget}
      />

      {isDrawerOpen && (
        <WidgetPicker
          onAdd={handleAddWidget}
          existingWidgets={dashboard.widgets}
          onClose={() => setIsDrawerOpen(false)}
        />
      )}

      {isConfigPanelOpen && selectedWidget && (
        <WidgetConfigPanel
          widget={selectedWidget}
          onSave={handleConfigSave}
          onRemove={handleRemoveWidget}
          onClose={handleConfigClose}
        />
      )}
    </div>
  );
}