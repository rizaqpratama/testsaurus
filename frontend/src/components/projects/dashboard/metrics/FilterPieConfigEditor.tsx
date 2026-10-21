'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import type { TestCaseFilterPieSegment } from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/Field';
import TestCaseFilterControls from '@/components/test-cases/TestCaseFilterControls';
import type { MetricConfigEditorProps } from '../view-registry';
import { completeFilter, filterSummary, newPieSegment, pieSegmentColor } from './filter-pie';

export default function FilterPieConfigEditor({ config, projectId, onChange }: MetricConfigEditorProps) {
  const segments = (Array.isArray(config.segments) ? config.segments : []) as TestCaseFilterPieSegment[];
  const [expandedId, setExpandedId] = useState<string | null>(segments[0]?.id ?? null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const nameInputs = useRef(new Map<string, HTMLInputElement>());
  useEffect(() => { if (focusId) nameInputs.current.get(focusId)?.focus(); }, [focusId]);
  const prefix = useId();
  const update = (id: string, patch: Partial<TestCaseFilterPieSegment>) =>
    onChange({ segments: segments.map(segment => segment.id === id ? { ...segment, ...patch } : segment) });
  return <section className="flex min-w-0 flex-col gap-4" aria-label="Pie chart segments">
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="font-medium">Segments</h3>
        <p className="text-xs text-[var(--muted-foreground)]">Name each slice and choose the test cases it counts.</p>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-[var(--muted-foreground)]" aria-label={`${segments.length} of 10 segments`}>{segments.length}/10</span>
    </div>
    <div className="flex flex-col gap-3">
      {segments.map((segment, index) => {
        const open = expandedId === segment.id;
        const invalid = !segment.label.trim() || segment.label.length > 80;
        const id = `${prefix}-${segment.id}`;
        return <section key={segment.id} aria-label={`Segment ${index + 1}`} className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--canvas-soft)]">
          <div className="flex items-center gap-3 p-4">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ backgroundColor: pieSegmentColor(index) }} />
            <Field className="min-w-0 flex-1" data-invalid={invalid}>
              <FieldLabel htmlFor={`${id}-name`}>Segment {index + 1} name</FieldLabel>
              <Input id={`${id}-name`} value={segment.label} maxLength={80} aria-invalid={invalid}
                ref={input => { if (input) nameInputs.current.set(segment.id, input); else nameInputs.current.delete(segment.id); }}
                aria-describedby={invalid ? `${id}-error` : undefined}
                onChange={e => update(segment.id, { label: e.target.value })} placeholder="e.g. Critical coverage" />
              {invalid && <FieldError id={`${id}-error`}>Enter a name of 1–80 characters.</FieldError>}
            </Field>
            <Button type="button" size="icon" variant="ghost" className="size-10" aria-label={`Remove segment ${index + 1}`} disabled={segments.length === 1}
              onClick={() => {
                onChange({ segments: segments.filter(s => s.id !== segment.id) });
                const neighbor = segments[index + 1]?.id ?? segments[index - 1]?.id ?? null;
                if (open) setExpandedId(neighbor);
                setFocusId(neighbor);
              }}><Trash2 /></Button>
          </div>
          <Button type="button" variant="ghost" className="h-auto w-full justify-start rounded-none border-t border-[var(--border)] px-4 py-3"
            aria-expanded={open} aria-controls={`${id}-filters`} aria-label={`Filters for segment ${index + 1}`}
            onClick={() => setExpandedId(open ? null : segment.id)}>
            <ChevronDown className={open ? 'rotate-180' : undefined} data-icon="inline-start" />
            <span className="flex min-w-0 flex-col items-start gap-1 text-left">
              <span>Filters</span>
              <span className="max-w-full truncate text-xs font-normal text-[var(--muted-foreground)]">{filterSummary(segment.filter)}</span>
            </span>
          </Button>
          {open && <div id={`${id}-filters`} className="border-t border-[var(--border)] px-2 py-3">
            <FieldGroup>
              <TestCaseFilterControls neutral key={`${projectId}:${segment.id}`} projectId={projectId} draft={completeFilter(segment.filter)}
                onDraftChange={filter => update(segment.id, { filter })} />
            </FieldGroup>
          </div>}
        </section>;
      })}
    </div>
    <Button type="button" variant="outline" className="h-10 w-full border-dashed" disabled={segments.length >= 10}
      onClick={() => {
        const segment = newPieSegment(segments.length + 1);
        onChange({ segments: [...segments, segment] });
        setExpandedId(segment.id);
        setFocusId(segment.id);
      }}><Plus data-icon="inline-start" />Add segment</Button>
    <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">Each segment counts independently. Use filters that don’t overlap. The pie total is the sum of all segments.</p>
  </section>;
}
