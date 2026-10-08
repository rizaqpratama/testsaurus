'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, GripVertical, Settings2 } from 'lucide-react';
import type {
  DashboardBreakpoint,
  DashboardWidget,
  WidgetCatalogEntry,
  WidgetResult,
} from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { columns } from './layout';
import { widgetViews } from './view-registry';
import WidgetSettings from './WidgetSettings';
import {
  GRID_GAP,
  GRID_ROW_HEIGHT,
  gridPitch,
  useGridInteraction,
} from './useGridInteraction';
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
  return (
    <div className="flex flex-col gap-3">
      {editing && (
        <p className="text-xs text-[var(--muted-foreground)]">
          Drag the Move handle to reposition a widget; drag its lower-right
          corner to resize. Widgets snap to {columns[bp]} columns in the {bp}{' '}
          grid. Use widget settings for keyboard position and size controls,
          then Save the dashboard.
        </p>
      )}
      <div
        ref={ref}
        className="grid gap-4"
        data-testid="widget-grid"
        style={{
          gridTemplateColumns: `repeat(${columns[bp]}, minmax(0,1fr))`,
          gridAutoRows: `${GRID_ROW_HEIGHT}px`,
          gap: GRID_GAP,
          minHeight: editing ? 4 * pitch.y - GRID_GAP : undefined,
          backgroundImage: editing
            ? 'linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)'
            : undefined,
          backgroundSize: editing ? `${pitch.x}px ${pitch.y}px` : undefined,
        }}
      >
        {displayed
          .filter((w) => editing || !w.hidden)
          .map((w) => {
            const layout = w.layouts[bp],
              result = results[w.id],
              View = widgetViews[w.viewKey];
            const active = preview?.id === w.id;
            return (
              <section
                key={w.id}
                data-widget-id={w.id}
                aria-label={w.title || w.metricKey}
                className="relative flex min-h-0 min-w-0 flex-col overflow-hidden gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-4"
                style={{
                  gridColumn: `${layout.x + 1} / span ${layout.w}`,
                  gridRow: `${layout.y + 1} / span ${layout.h}`,
                  outline: active ? '2px solid var(--accent)' : undefined,
                  outlineOffset: active ? 2 : undefined,
                  zIndex: active ? 1 : undefined,
                }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {w.title || w.metricKey}
                    {w.hidden ? ' (hidden)' : ''}
                  </h2>
                  {editing && (
                    <>
                      {!lockedIds.has(w.id) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="cursor-grab active:cursor-grabbing"
                          style={{ touchAction: 'none' }}
                          aria-label={`Move ${w.title}`}
                          onPointerDown={(e) => start(e, w, 'move')}
                          onClick={e => { if(e.detail === 0) setSettingsId(w.id); }}
                        >
                          <GripVertical data-icon="inline-start" />
                          Move
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Configure ${w.title}`}
                        onClick={() => setSettingsId(w.id)}
                      >
                        <Settings2 />
                      </Button>
                    </>
                  )}
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  {w.hidden ? (
                    <p className="text-sm text-[var(--muted-foreground)]">
                      Hidden widget. Show it from widget settings.
                    </p>
                  ) : loading && !result ? (
                    <p role="status">Loading widget…</p>
                  ) : result?.status === 'ready' ? (
                    View ? (
                      <View
                        projectId={projectId}
                        widget={w}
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
                  <div className="flex shrink-0 items-center justify-between gap-2 pr-6 text-xs text-[var(--muted-foreground)]">
                    <span>
                      {layout.w} × {layout.h} blocks · Column {layout.x + 1},
                      row {layout.y + 1}
                    </span>
                    {!lockedIds.has(w.id) && (
                      <Button
                        variant="outline"
                        size="icon-xs"
                        className="absolute bottom-1 right-1 cursor-nwse-resize"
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
