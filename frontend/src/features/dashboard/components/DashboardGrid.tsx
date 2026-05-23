'use client';

import { Responsive, WidthProvider } from 'react-grid-layout/legacy';
import type { DashboardWidget, DashboardLayoutItem, WidgetData } from '../types';
import { widgetRegistry } from '../widgetRegistry';
import WidgetShell from './WidgetShell';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

const ResponsiveGridLayout = WidthProvider(Responsive);

type Props = {
  widgets: DashboardWidget[];
  editMode: boolean;
  widgetResults: Record<string, WidgetData>;
  widgetErrors: Record<string, string>;
  widgetDataLoading: boolean;
  onLayoutChange: (layout: DashboardLayoutItem[]) => void;
  onOpenConfig: (widgetId: string) => void;
  onRemoveWidget: (widgetId: string) => void;
};

export default function DashboardGrid({
  widgets,
  editMode,
  widgetResults,
  widgetErrors,
  widgetDataLoading,
  onLayoutChange,
  onOpenConfig,
  onRemoveWidget,
}: Props) {
  const enabledWidgets = widgets.filter((w) => w.enabled);
  const layout = enabledWidgets.map((w) => ({
    i: w.id,
    x: w.layout.x,
    y: w.layout.y,
    w: w.layout.w,
    h: w.layout.h,
  }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleLayoutChange(currentLayout: any) {
    const items = Array.isArray(currentLayout) ? currentLayout : [currentLayout];
    const newLayout: DashboardLayoutItem[] = items.map((item: { i: string; x: number; y: number; w: number; h: number }) => ({
      i: item.i,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    }));
    onLayoutChange(newLayout);
  }

  return (
    <div className="dashboard-grid">
      <ResponsiveGridLayout
        layouts={{ lg: layout }}
        cols={{ lg: 12, md: 10, sm: 6 }}
        rowHeight={80}
        isDraggable={editMode}
        isResizable={editMode}
        draggableHandle=".drag-handle"
        onLayoutChange={handleLayoutChange}
        containerPadding={[0, 0]}
        margin={[16, 16]}
      >
        {enabledWidgets.map((widget) => {
          const Component = widgetRegistry[widget.widgetType];
          const data = widgetResults[widget.id];
          const error = widgetErrors[widget.id];

          return (
            <div key={widget.id}>
              <WidgetShell
                widget={widget}
                editMode={editMode}
                onOpenConfig={() => onOpenConfig(widget.id)}
                onRemove={() => onRemoveWidget(widget.id)}
                loading={widgetDataLoading && !data}
                error={error}
              >
                {Component && data ? <Component data={data} /> : null}
              </WidgetShell>
            </div>
          );
        })}
      </ResponsiveGridLayout>
    </div>
  );
}