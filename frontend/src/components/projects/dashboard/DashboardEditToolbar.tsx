'use client';
import { MoreHorizontal, Plus, Redo2, Undo2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field, FieldLabel } from '@/components/ui/Field';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu';

export default function DashboardEditToolbar({ name, shared, dirty, busy, canUndo, canRedo, onNameChange, onNameBlur, onAdd, onUndo, onRedo, onSave, onCancel, onReset, onReload }: {
  name: string; shared: boolean; dirty: boolean; busy: boolean; canUndo: boolean; canRedo: boolean;
  onNameChange: (name: string) => void; onNameBlur: () => void;
  onAdd: () => void; onUndo: () => void; onRedo: () => void; onSave: () => void;
  onCancel: () => void; onReset: () => void; onReload: () => void;
}) {
  return <div role="region" aria-label="Dashboard editing" className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-3">
    <Field className="min-w-36 flex-1 sm:max-w-xs">
      <FieldLabel htmlFor="dashboard-name" className="sr-only">Dashboard name</FieldLabel>
      <Input id="dashboard-name" value={name} maxLength={80} disabled={busy} onChange={(event) => onNameChange(event.target.value)} onBlur={onNameBlur} />
    </Field>
    <span role="status" className="text-xs text-[var(--muted-foreground)]">{dirty ? 'Unsaved changes' : 'No changes'}{shared ? ' · Shared' : ''}</span>
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" disabled={busy} onClick={onAdd}><Plus data-icon="inline-start" />Add widget</Button>
      <Button variant="outline" size="icon-sm" aria-label="Undo" title="Undo (⌘/Ctrl+Z)" disabled={busy || !canUndo} onClick={onUndo}><Undo2 /></Button>
      <Button variant="outline" size="icon-sm" aria-label="Redo" title="Redo (⌘/Ctrl+Shift+Z)" disabled={busy || !canRedo} onClick={onRedo}><Redo2 /></Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon-sm" aria-label="More dashboard actions" disabled={busy}><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuGroup>
          <DropdownMenuItem onSelect={onReset}>{shared ? 'Restore starter layout' : 'Reset to Project Default'}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onReload}>Discard draft and reload</DropdownMenuItem>
        </DropdownMenuGroup></DropdownMenuContent>
      </DropdownMenu>
      <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>Cancel</Button>
      <Button variant="cta" size="sm" disabled={busy || !name.trim() || !dirty} onClick={onSave}>{busy ? 'Saving…' : 'Save'}</Button>
    </div>
  </div>;
}
