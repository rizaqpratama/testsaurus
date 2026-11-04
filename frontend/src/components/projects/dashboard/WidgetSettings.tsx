'use client';
import { useState } from 'react';
import type {
  DashboardBreakpoint,
  DashboardWidget,
  WidgetCatalogEntry,
} from '@testsaurus/shared';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/Field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { metricConfigEditors } from './view-registry';
import { changeLayout, columns } from './layout';
import { FILTER_PIE_METRIC, pieConfigError } from './metrics/filter-pie';
export default function WidgetSettings({
  widget: savedWidget,
  widgets: savedWidgets,
  definition,
  projectId,
  breakpoint,
  lockedIds,
  onChange: onDashboardChange,
  onClose,
}: {
  widget: DashboardWidget;
  widgets: DashboardWidget[];
  definition?: WidgetCatalogEntry;
  projectId: number;
  breakpoint: DashboardBreakpoint;
  lockedIds: ReadonlySet<string>;
  onChange: (widgets: DashboardWidget[]) => void;
  onClose: () => void;
}) {
  const staged = savedWidget.metricKey === FILTER_PIE_METRIC;
  const [localWidgets, setLocalWidgets] = useState(savedWidgets);
  const widgets = staged ? localWidgets : savedWidgets;
  const widget = widgets.find(w => w.id === savedWidget.id) ?? savedWidget;
  const onChange = staged ? setLocalWidgets : onDashboardChange;
  const configError = staged ? pieConfigError(widget.metricConfig, widget.title) : '';
  const ConfigEditor = metricConfigEditors[widget.metricKey];
  const layout = widget.layouts[breakpoint];
  const update = (patch: Partial<DashboardWidget>) =>
    onChange(widgets.map((w) => (w.id === widget.id ? { ...w, ...patch } : w)));
  const geometry = (patch: Partial<typeof layout>) =>
    onChange(changeLayout(widgets, widget.id, breakpoint, patch, lockedIds));
  return (
    <Modal open title="Widget settings" onClose={onClose} size={staged ? 'lg' : 'md'}>
      {definition ? (
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`title-${widget.id}`}>Widget title</FieldLabel>
            <Input
              id={`title-${widget.id}`}
              value={widget.title}
              maxLength={120}
              onChange={(e) => update({ title: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`view-${widget.id}`}>View</FieldLabel>
            <Select
              value={widget.viewKey}
              onValueChange={(v) =>
                update({
                  viewKey: v as DashboardWidget['viewKey'],
                  viewConfig: widget.viewConfig,
                })
              }
            >
              <SelectTrigger id={`view-${widget.id}`}>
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
          {['line', 'bar', 'pie', 'donut'].includes(widget.viewKey) && (
            <Field>
              <FieldLabel htmlFor={`chart-label-${widget.id}`}>Values on chart</FieldLabel>
              <Select
                value={String(widget.viewConfig.chartLabelMode ?? 'none')}
                onValueChange={(chartLabelMode) => update({ viewConfig: { ...widget.viewConfig, chartLabelMode } })}
              >
                <SelectTrigger id={`chart-label-${widget.id}`}><SelectValue /></SelectTrigger>
                <SelectContent><SelectGroup>
                  <SelectItem value="none">Hide values</SelectItem>
                  <SelectItem value="number">Number</SelectItem>
                  <SelectItem value="percentage">Percentage</SelectItem>
                </SelectGroup></SelectContent>
              </Select>
            </Field>
          )}
          {ConfigEditor && (
            <ConfigEditor
              projectId={projectId}
              config={widget.metricConfig}
              onChange={(metricConfig) => update({ metricConfig })}
            />
          )}
          {widget.viewKey !== 'table' && (widget.metricKey === 'failure_trend_over_time' || widget.metricKey === 'recurring_failure_ranking') && (
            <Field>
              <FieldLabel htmlFor={`measure-${widget.id}`}>Chart value</FieldLabel>
              <select id={`measure-${widget.id}`} className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm" value={String(widget.viewConfig.measure ?? (widget.metricKey === 'failure_trend_over_time' ? 'failure_percentage' : 'failure_count'))} onChange={(event) => update({ viewConfig: { ...widget.viewConfig, measure: event.target.value } })}>
                <option value="failure_percentage">Failure percentage</option>
                <option value="failure_count">Failed + error count</option>
              </select>
            </Field>
          )}
          <p className="text-sm">
            Position and size in {breakpoint} grid blocks
          </p>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                {
                  key: 'x',
                  label: 'Column',
                  min: 1,
                  max: columns[breakpoint] - layout.w + 1,
                  offset: 1,
                },
                { key: 'y', label: 'Row', min: 1, max: 1001, offset: 1 },
                {
                  key: 'w',
                  label: 'Width (blocks)',
                  min: 1,
                  max: columns[breakpoint],
                  offset: 0,
                },
                {
                  key: 'h',
                  label: 'Height (blocks)',
                  min: 1,
                  max: 20,
                  offset: 0,
                },
              ] as const
            ).map((field) => (
              <Field key={field.key}>
                <FieldLabel htmlFor={`${widget.id}-${field.key}`}>
                  {field.label}
                </FieldLabel>
                <Input
                  id={`${widget.id}-${field.key}`}
                  type="number"
                  min={field.min}
                  max={field.max}
                  value={layout[field.key] + field.offset}
                  onChange={(e) => {
                    if (
                      e.target.value !== '' &&
                      Number.isInteger(Number(e.target.value))
                    )
                      geometry({
                        [field.key]: Number(e.target.value) - field.offset,
                      });
                  }}
                />
              </Field>
            ))}
          </div>
          <Button
            variant="outline"
            onClick={() => update({ hidden: !widget.hidden })}
          >
            {widget.hidden ? 'Show' : 'Hide'}
          </Button>
        </FieldGroup>
      ) : (
        <p className="text-sm text-[var(--muted-foreground)]">
          This widget is unavailable or restricted. Its saved configuration is
          preserved.
        </p>
      )}
      <div className="flex justify-between gap-2">
        <Button
          variant="destructive"
          onClick={() => {
            onDashboardChange(savedWidgets.filter((w) => w.id !== widget.id));
            onClose();
          }}
        >
          Remove widget
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>{staged ? 'Cancel' : 'Done'}</Button>
          {staged && definition && <Button variant="cta" disabled={!!configError} onClick={() => {
            if (pieConfigError(widget.metricConfig, widget.title)) return;
            onDashboardChange(localWidgets);
            onClose();
          }}>Apply changes</Button>}
        </div>
      </div>
      {staged && configError && <p role="alert" className="rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">{configError}</p>}
    </Modal>
  );
}
