'use client';
import { useEffect, useRef, useState } from 'react';
import type {
  DashboardBreakpoint,
  DashboardWidget,
  WidgetCatalogEntry,
  WidgetResult,
} from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldLabel } from '@/components/ui/Field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { changeLayout, columns, moveWidget } from './layout';
import { widgetViews, metricConfigEditors } from './view-registry';
export default function WidgetGrid({
  widgets,
  projectId,
  editing,
  catalog,
  results,
  loading,
  onChange,
  onRetry,
}: {
  widgets: DashboardWidget[];
  projectId: number;
  editing: boolean;
  catalog: WidgetCatalogEntry[];
  results: Record<string, WidgetResult>;
  loading: boolean;
  onChange: (widgets: DashboardWidget[]) => void;
  onRetry: () => void;
}) {
  const [bp, setBp] = useState<DashboardBreakpoint>('desktop');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () =>
      setBp(
        window.innerWidth < 640
          ? 'mobile'
          : window.innerWidth < 1024
            ? 'tablet'
            : 'desktop',
      );
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const gesture = (
    event: React.PointerEvent<HTMLButtonElement>,
    w: DashboardWidget,
    resize: boolean,
  ) => {
    const button = event.currentTarget;
    button.setPointerCapture(event.pointerId);
    const startX = event.clientX,
      startY = event.clientY,
      layout = w.layouts[bp];
    const width = (ref.current?.clientWidth ?? 1200) / columns[bp];
    const finish = (e: PointerEvent) => {
      button.removeEventListener('pointerup', finish);
      button.removeEventListener('pointercancel', cancel);
      const dx = Math.round((e.clientX - startX) / width),
        dy = Math.round((e.clientY - startY) / 72);
      onChange(
        changeLayout(
          widgets,
          w.id,
          bp,
          resize
            ? { w: layout.w + dx, h: layout.h + dy }
            : { x: layout.x + dx, y: layout.y + dy },
        ),
      );
    };
    const cancel = () => {
      button.removeEventListener('pointerup', finish);
      button.removeEventListener('pointercancel', cancel);
    };
    button.addEventListener('pointerup', finish);
    button.addEventListener('pointercancel', cancel);
  };
  return (
    <div
      ref={ref}
      className="grid gap-4"
      style={{
        gridTemplateColumns: `repeat(${columns[bp]}, minmax(0, 1fr))`,
        gridAutoRows: 'minmax(72px, auto)',
      }}
    >
      {widgets
        .filter((w) => editing || !w.hidden)
        .map((w) => {
          const layout = w.layouts[bp];
          const definition = catalog.find((c) => c.metricKey === w.metricKey);
          const result = results[w.id];
          const View = widgetViews[w.viewKey];
          const ConfigEditor = metricConfigEditors[w.metricKey];
          const update = (patch: Partial<DashboardWidget>) =>
            onChange(
              widgets.map((x) => (x.id === w.id ? { ...x, ...patch } : x)),
            );
          return (
            <section
              key={w.id}
              aria-label={w.title || w.metricKey}
              className="flex min-w-0 flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-4"
              style={{
                gridColumn: `${layout.x + 1} / span ${layout.w}`,
                gridRow: `${layout.y + 1} / span ${layout.h}`,
              }}
            >
              <h2 className="text-sm font-semibold">
                {w.title || definition?.label || w.metricKey}
                {w.hidden ? ' (hidden)' : ''}
              </h2>
              {editing && (
                <>
                  {definition ? (
                    <>
                      {ConfigEditor && (
                        <ConfigEditor
                          projectId={projectId}
                          config={w.metricConfig}
                          onChange={(metricConfig) => update({ metricConfig })}
                        />
                      )}
                      <Field>
                        <FieldLabel htmlFor={`title-${w.id}`}>
                          Widget title
                        </FieldLabel>
                        <Input
                          id={`title-${w.id}`}
                          value={w.title}
                          maxLength={120}
                          onChange={(e) => update({ title: e.target.value })}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`view-${w.id}`}>View</FieldLabel>
                        <Select
                          value={w.viewKey}
                          onValueChange={(v) =>
                            update({
                              viewKey: v as DashboardWidget['viewKey'],
                              viewConfig: {},
                            })
                          }
                        >
                          <SelectTrigger id={`view-${w.id}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {definition.views.map((v) => (
                                <SelectItem key={v} value={v}>
                                  {v}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onPointerDown={(e) => gesture(e, w, false)}
                          style={{ touchAction: 'none' }}
                          aria-label={`Drag ${w.title}`}
                        >
                          Move
                        </Button>
                        <Button
                          variant="outline"
                          onPointerDown={(e) => gesture(e, w, true)}
                          style={{ touchAction: 'none' }}
                          aria-label={`Resize ${w.title}`}
                        >
                          Resize
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            onChange(moveWidget(widgets, w.id, bp, -1))
                          }
                        >
                          Move earlier
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            onChange(moveWidget(widgets, w.id, bp, 1))
                          }
                        >
                          Move later
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            onChange(
                              changeLayout(widgets, w.id, bp, {
                                w: layout.w - 1,
                              }),
                            )
                          }
                        >
                          Narrower
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            onChange(
                              changeLayout(widgets, w.id, bp, {
                                w: layout.w + 1,
                              }),
                            )
                          }
                        >
                          Wider
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            onChange(
                              changeLayout(widgets, w.id, bp, {
                                h: layout.h - 1,
                              }),
                            )
                          }
                        >
                          Shorter
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            onChange(
                              changeLayout(widgets, w.id, bp, {
                                h: layout.h + 1,
                              }),
                            )
                          }
                        >
                          Taller
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => update({ hidden: !w.hidden })}
                        >
                          {w.hidden ? 'Show' : 'Hide'}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[var(--muted-foreground)]">
                      This widget is unavailable or restricted. Its saved
                      configuration is preserved.
                    </p>
                  )}
                  <Button
                    variant="destructive"
                    onClick={() =>
                      onChange(widgets.filter((x) => x.id !== w.id))
                    }
                  >
                    Remove widget
                  </Button>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Editing {bp} layout
                  </p>
                </>
              )}
              {!w.hidden &&
                (loading && !result ? (
                  <p role="status">Loading widget…</p>
                ) : result?.status === 'ready' ? (
                  View ? (
                    <View widget={w} data={result.data} />
                  ) : (
                    <p>View unavailable. Saved configuration is preserved.</p>
                  )
                ) : (
                  <div className="flex flex-col gap-2 text-sm">
                    <p>
                      {result ? result.message : 'Widget data is unavailable.'}
                    </p>
                    <Button variant="outline" onClick={onRetry}>
                      Retry
                    </Button>
                  </div>
                ))}
            </section>
          );
        })}
    </div>
  );
}
