'use client';
import { useState } from 'react';
import type { WidgetCatalogEntry } from '@testsaurus/shared';
import { Plus } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldLabel } from '@/components/ui/Field';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';

export default function DashboardWidgetPicker({ open, onOpenChange, catalog, error, count, onAdd }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: WidgetCatalogEntry[];
  error: string;
  count: number;
  onAdd: (entry: WidgetCatalogEntry) => void;
}) {
  const [search, setSearch] = useState('');
  const choices = catalog.filter((entry) => entry.label.toLowerCase().includes(search.trim().toLowerCase()));
  return <Dialog open={open} onOpenChange={(value) => { onOpenChange(value); if (!value) setSearch(''); }}>
    <DialogContent className="left-auto right-0 top-0 flex h-dvh w-full max-w-md translate-x-0 translate-y-0 flex-col rounded-none border-l border-[var(--border)] sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Add widget</DialogTitle>
        <DialogDescription>Choose a metric to add to your dashboard. You can configure it next.</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="widget-search">Search widgets</FieldLabel>
        <Input id="widget-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name…" />
      </Field>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain" aria-label="Widget picker">
        {error ? <p role="alert" className="text-[var(--destructive)]">Widget catalog could not be loaded: {error}</p>
          : !catalog.length ? <p>No widgets are available with your current project permissions.</p>
          : !choices.length ? <p role="status">No matching widgets.</p>
          : choices.map((entry) => <Button key={entry.metricKey} variant="outline" className="h-auto justify-start py-3" disabled={count >= 30} onClick={() => { onOpenChange(false); setSearch(''); onAdd(entry); }}>
            <Plus data-icon="inline-start" />Add {entry.label}
          </Button>)}
      </div>
      <p className="text-xs text-[var(--muted-foreground)]">{count}/30 widgets{count >= 30 ? ' · Remove a widget before adding another.' : ''}</p>
    </DialogContent>
  </Dialog>;
}
