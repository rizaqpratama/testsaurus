'use client';
import { memo, useEffect, useRef, useState } from 'react';
import { ArrowDownRight, Settings2 } from 'lucide-react';
import type {
  DashboardBreakpoint,
  DashboardWidget,
  WidgetCatalogEntry,
  WidgetResult,
} from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { columns } from './layout';
import { widgetViews, type WidgetViewProps } from './view-registry';
import WidgetSettings from './WidgetSettings';
import {
  GRID_GAP,
  gridPitch,
  useGridInteraction,
} from './useGridInteraction';
const StableWidgetView = memo(function StableWidgetView(props: WidgetViewProps) {
  const View = widgetViews[props.widget.viewKey];
  return View ? <View {...props} /> : null;
});
export default function WidgetGrid({
  widgets,
  projectId,
  editing,
  catalog,
  results,
  loading,
  newWidgetId,
  onChange,
  onRetry,
}: {
  widgets: DashboardWidget[];
  projectId: number;
  editing: boolean;
  catalog: WidgetCatalogEntry[];
  results: Record<string, WidgetResult>;
  loading: boolean;
  newWidgetId?: string | null;
  onChange: (widgets: DashboardWidget[]) => void;
  onRetry: () => void;
}) {
  const [bp, setBp] = useState<DashboardBreakpoint>('desktop');
  const [width, setWidth] = useState(1200);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const openedNewWidgetId = useRef<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => {
      const measured =
        ref.current?.getBoundingClientRect().width || window.innerWidth;
      setWidth(measured);
      setBp(measured < 640 ? 'mobile' : measured < 1024 ? 'tablet' : 'desktop');
    };
    update();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (ref.current) observer?.observe(ref.current);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);
  useEffect(() => {
    if (!editing) setSettingsId(null);
  }, [editing]);
  useEffect(() => {
    if (
      editing &&
      newWidgetId &&
      newWidgetId !== openedNewWidgetId.current &&
      widgets.some((w) => w.id === newWidgetId)
    ) {
      openedNewWidgetId.current = newWidgetId;
      setSettingsId(newWidgetId);
    }
  }, [editing, newWidgetId, widgets]);
  const lockedIds = new Set(
    widgets
      .filter((w) => !catalog.some((c) => c.metricKey === w.metricKey))
      .map((w) => w.id),
  );
  const { preview, start } = useGridInteraction({
    widgets,
    breakpoint: bp,
    editing,
    width,
    gridRef: ref,
    lockedIds,
    onChange,
  });
  const displayed = preview?.widgets ?? widgets;
  const selected = widgets.find((w) => w.id === settingsId);
  const pitch = gridPitch(width, bp);
  const target = preview?.widgets.find((widget) => widget.id === preview.id)?.layouts[bp];
  const visible = displayed.filter((widget) => editing || !widget.hidden);
  const rows = Math.max(editing ? 4 : 0, ...visible.map((widget) => widget.layouts[bp].y + widget.layouts[bp].h));
  return (
    <div className="flex flex-col gap-3">
      {editing && (
        <p className="text-xs text-[var(--muted-foreground)]">
          Drag a widget header to reposition it; drag its lower-right
          corner to resize. Widgets snap to {columns[bp]} columns in the {bp}{' '}
          grid. Use widget settings for keyboard position and size controls,
          then Save the dashboard.
        </p>
      )}
      <div
        ref={ref}
        className="relative"
        data-testid="widget-grid"
        style={{
          minHeight: editing ? 4 * pitch.y - GRID_GAP : undefined,
          height: Math.max(0, rows * pitch.y - GRID_GAP),
          backgroundImage: editing
            ? 'linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)'
            : undefined,
          backgroundSize: editing ? `${pitch.x}px ${pitch.y}px` : undefined,
        }}
      >
        {preview && target && <div
          data-testid="widget-drop-placeholder"
          aria-hidden="true"
          className="pointer-events-none absolute rounded-lg border-2 border-dashed border-[var(--primary)] bg-[var(--primary)]/10"
          style={{ left: target.x * pitch.x, top: target.y * pitch.y, width: target.w * pitch.x - GRID_GAP, height: target.h * pitch.y - GRID_GAP }}
        />}
        {displayed
          .filter((w) => editing || !w.hidden)
          .map((w) => {
            const active = preview?.id === w.id;
            const original = widgets.find((widget) => widget.id === w.id) ?? w;
            const targetLayout = w.layouts[bp];
            const layout = active ? original.layouts[bp] : w.layouts[bp],
              result = results[w.id],
              View = widgetViews[w.viewKey];
            return (
              <section
                key={w.id}
                data-widget-id={w.id}
                aria-label={w.title || w.metricKey}
                className="absolute flex min-h-0 min-w-0 flex-col overflow-hidden gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-4 motion-safe:transition-transform motion-safe:duration-150"
                style={{
                  left: 0,
                  top: 0,
                  width: layout.w * pitch.x - GRID_GAP,
                  height: layout.h * pitch.y - GRID_GAP,
                  transform: `translate3d(${layout.x * pitch.x}px, ${layout.y * pitch.y}px, 0)`,
                  transitionDuration: active || !editing ? '0ms' : undefined,
                  willChange: active ? 'transform' : undefined,
                  outline: active ? '2px solid var(--primary)' : undefined,
                  outlineOffset: active ? 2 : undefined,
                  zIndex: active ? 1 : undefined,
                }}
              >
                <div
                  className={cn('flex min-w-0 items-center gap-2', editing && !lockedIds.has(w.id) && 'min-h-11 cursor-grab active:cursor-grabbing')}
                  style={{ touchAction: editing && !lockedIds.has(w.id) ? 'none' : undefined }}
                  title={editing && !lockedIds.has(w.id) ? 'Drag header to move this widget' : undefined}
                  onPointerDown={(event) => {
                    if ((event.target as Element).closest('button, a, input, select, textarea, [role="button"]')) return;
                    start(event, w, 'move');
                  }}
                >
                  <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {w.title || w.metricKey}
                    {w.hidden ? ' (hidden)' : ''}
                  </h2>
                  {editing && (
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="size-11"
                        aria-label={`Configure ${w.title}`}
                        onClick={() => setSettingsId(w.id)}
                      >
                        <Settings2 />
                      </Button>
                  )}
                </div>
                <div data-widget-content className="min-h-0 flex-1 overflow-auto">
                  {w.hidden ? (
                    <p className="text-sm text-[var(--muted-foreground)]">
                      Hidden widget. Show it from widget settings.
                    </p>
                  ) : loading && !result ? (
                    <p role="status">Loading widget…</p>
                  ) : result?.status === 'ready' ? (
                    View ? (
                      <StableWidgetView
                        projectId={projectId}
                        widget={original}
                        data={result.data}
                      />
                    ) : (
                      <p>View unavailable. Saved configuration is preserved.</p>
                    )
                  ) : (
                    <div className="flex flex-col gap-2 text-sm">
                      <p>
                        {result
                          ? result.message
                          : 'Widget data is unavailable.'}
                      </p>
                      <Button variant="outline" onClick={onRetry}>
                        Retry
                      </Button>
                    </div>
                  )}
                </div>
                {editing && (
                  <div className="flex min-h-7 shrink-0 items-center justify-between gap-2 pr-12 text-xs text-[var(--muted-foreground)]">
                    <span>
                      {targetLayout.w} × {targetLayout.h} blocks · Column {targetLayout.x + 1},
                      row {targetLayout.y + 1}
                    </span>
                    {!lockedIds.has(w.id) && (
                      <Button
                        variant="outline"
                        size="icon-xs"
                        className="absolute bottom-0 right-0 size-11 cursor-nwse-resize"
                        style={{ touchAction: 'none' }}
                        aria-label={`Resize ${w.title}`}
                        onPointerDown={(e) => start(e, w, 'resize')}
                        onClick={(e) => {
                          if (e.detail === 0) setSettingsId(w.id);
                        }}
                      >
                        <ArrowDownRight />
                      </Button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {preview
          ? `${preview.mode === 'move' ? 'Moving' : 'Resizing'} widget. ${preview.widgets.find((w) => w.id === preview.id)?.layouts[bp].w} by ${preview.widgets.find((w) => w.id === preview.id)?.layouts[bp].h} blocks. Press Escape to cancel.`
          : ''}
      </p>
      {editing && selected && (
        <WidgetSettings
          widget={selected}
          widgets={widgets}
          definition={catalog.find((c) => c.metricKey === selected.metricKey)}
          projectId={projectId}
          breakpoint={bp}
          lockedIds={lockedIds}
          onChange={onChange}
          onClose={() => setSettingsId(null)}
        />
      )}
    </div>
  );
}
