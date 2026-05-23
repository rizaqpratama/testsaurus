'use client';

import { useEffect, useState } from 'react';
import type { DashboardWidget, GetWidgetCatalogResponse } from '../types';
import { fetchWidgetCatalog } from '../hooks/useDashboard';

type CatalogWidget = GetWidgetCatalogResponse['categories'][number]['widgets'][number];

type Props = {
  onAdd: (widget: DashboardWidget) => void;
  existingWidgets: DashboardWidget[];
  onClose: () => void;
};

export default function WidgetPicker({ onAdd, onClose }: Props) {
  const [catalog, setCatalog] = useState<GetWidgetCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchWidgetCatalog()
      .then(setCatalog)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function handleAdd(
    category: GetWidgetCatalogResponse['categories'][number],
    item: CatalogWidget,
  ) {
    const id = `${item.metric}-${Date.now()}`;
    const widget: DashboardWidget = {
      id,
      dashboardId: '',
      widgetType: item.widgetType,
      title: item.defaultTitle,
      config: { metric: item.metric },
      layout: {
        i: id,
        x: 0,
        y: Infinity,
        w: item.defaultSize.w,
        h: item.defaultSize.h,
      },
      enabled: true,
    };
    onAdd(widget);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative w-full max-w-md bg-[var(--surface-card)] shadow-xl overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--hairline)]">
          <h2 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Add Widget</h2>
          <button
            onClick={onClose}
            className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)]"
          >
            ✕
          </button>
        </div>
        <div className="p-6">
          {loading && (
            <div className="text-[var(--muted)] text-[var(--body-sm)]">Loading catalog…</div>
          )}
          {catalog?.categories.map((category) => (
            <div key={category.key} className="mb-6">
              <h3 className="text-[var(--caption-uppercase)] font-medium text-[var(--muted)] uppercase tracking-wider mb-3">
                {category.label}
              </h3>
              <div className="space-y-3">
                {category.widgets.map((item) => (
                  <div
                    key={item.metric}
                    className="flex items-center justify-between p-3 rounded-lg border border-[var(--hairline-soft)] hover:border-[var(--hairline-strong)]"
                  >
                    <div>
                      <div className="text-[var(--title-sm)] font-medium text-[var(--ink)]">
                        {item.defaultTitle}
                      </div>
                      <div className="text-[var(--caption)] text-[var(--muted)]">
                        {item.widgetType} · {item.defaultSize.w}×{item.defaultSize.h}
                      </div>
                    </div>
                    <button
                      onClick={() => handleAdd(category, item)}
                      className="px-3 py-1 text-[var(--body-sm)] rounded bg-[var(--primary)] text-[var(--on-primary)] font-medium hover:bg-[var(--primary-active)]"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}