'use client';
import { useState } from 'react';
import { ChartPie } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/Field';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import FilterPieConfigEditor from './FilterPieConfigEditor';
import { newPieSegment, pieConfigError } from './filter-pie';

export interface FilterPieConfiguration { title: string; metricConfig: Record<string, unknown> }

export default function FilterPieCreateDialog({ projectId, count, onAdd, onClose }: {
  projectId: number;
  count: number;
  onAdd: (configuration: FilterPieConfiguration) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('Pie Chart');
  const [config, setConfig] = useState<Record<string, unknown>>(() => ({ segments: [newPieSegment(1)] }));
  const error = pieConfigError(config, title);
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden border border-[var(--border)] p-0 sm:max-w-2xl">
      <DialogHeader className="border-b border-[var(--border)] p-6 pr-12">
        <div className="mb-2 flex items-center gap-2 text-xs text-[var(--muted-foreground)]"><ChartPie className="size-4" aria-hidden="true" />Test case distribution</div>
        <DialogTitle>Configure Pie Chart</DialogTitle>
        <DialogDescription>Build a clear picture of your test cases, one segment at a time.</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-col gap-6 overflow-y-auto overscroll-contain p-4 sm:p-6">
        <FieldGroup>
          <Field data-invalid={!title.trim()}>
            <FieldLabel htmlFor="pie-widget-title">Widget title</FieldLabel>
            <Input id="pie-widget-title" className="h-10" value={title} maxLength={120} aria-invalid={!title.trim()} onChange={e => setTitle(e.target.value)} />
            <FieldDescription>A short, descriptive title for your dashboard.</FieldDescription>
          </Field>
          <FilterPieConfigEditor projectId={projectId} config={config} onChange={setConfig} />
        </FieldGroup>
        {error && <FieldError>{error}</FieldError>}
        {count >= 30 && <FieldError>Remove a widget before adding another. This dashboard has 30 widgets.</FieldError>}
      </div>
      <DialogFooter className="m-0 shrink-0 items-center bg-[var(--canvas-soft)] p-4 sm:justify-between">
        <p className="text-xs text-[var(--muted-foreground)]">Save the dashboard after adding your widget.</p>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onClose}>Cancel</Button>
          <Button type="button" variant="cta" className="h-10 flex-1 sm:flex-none" disabled={!!error || count >= 30}
            onClick={() => { if (!pieConfigError(config, title) && count < 30) onAdd({ title: title.trim(), metricConfig: config }); }}>Add widget</Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
