'use client';

import { Copy, LockKeyhole, MoreHorizontal, Pencil, Plus, Trash2, Users } from 'lucide-react';
import type { DashboardList, ProjectDashboardDefinition } from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { Field, FieldLabel } from '@/components/ui/Field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu';

export interface DashboardHeaderControlsProps {
  list: DashboardList;
  selected: number | null;
  current: ProjectDashboardDefinition | null;
  busy: boolean;
  editing: boolean;
  onSelect: (id: number) => void;
  onNew: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function DashboardHeaderControls({
  list, selected, current, busy, editing, onSelect, onNew, onCopy, onEdit, onDelete,
}: DashboardHeaderControlsProps) {
  const limitReached = list.dashboards.filter((d) => d.kind === 'personal').length >= 20;
  const canEdit = current?.schemaVersion === 1 && current.capabilities.canEdit;
  const visibility = (dashboard: ProjectDashboardDefinition) =>
    dashboard.kind === 'personal' ? 'Private dashboard' : 'Shared dashboard';
  const CurrentVisibilityIcon = current?.kind === 'personal' ? LockKeyhole : Users;

  return (
    <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto" role="group" aria-label="Dashboard controls">
      <Field className="min-w-0 basis-full sm:w-56 sm:basis-auto">
        <FieldLabel htmlFor="dashboard-select" className="sr-only">Dashboard</FieldLabel>
        <Select value={selected === null ? undefined : String(selected)} disabled={busy} onValueChange={(value) => onSelect(Number(value))}>
          <SelectTrigger
            id="dashboard-select"
            className="min-w-0 [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:flex-1"
            title={current ? `${current.name} · ${visibility(current)}` : undefined}
          >
            <SelectValue placeholder="Select dashboard">
              {current && (
                <span className="flex min-w-0 items-center gap-2">
                  <CurrentVisibilityIcon aria-hidden="true" className="text-[var(--muted-foreground)]" />
                  <span className="min-w-0 truncate text-left">{current.name}</span>
                  <span className="sr-only"> · {visibility(current)}</span>
                </span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent position="popper" align="end" className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)]">
            <SelectGroup>
              {list.dashboards.map((dashboard) => {
                const VisibilityIcon = dashboard.kind === 'personal' ? LockKeyhole : Users;
                return (
                  <SelectItem
                    key={dashboard.id}
                    value={String(dashboard.id)}
                    textValue={dashboard.name}
                    title={`${dashboard.name} · ${visibility(dashboard)}`}
                    className="[&>span:last-child]:flex [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1 [&>span:last-child]:items-center [&>span:last-child]:gap-2"
                  >
                    <VisibilityIcon aria-hidden="true" className="text-[var(--muted-foreground)]" />
                    <span className="min-w-0 whitespace-normal break-words">
                      {dashboard.name}
                      <span className="sr-only"> · {visibility(dashboard)}</span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {!editing && canEdit && (
        <Button variant="outline" disabled={busy} onClick={onEdit}>
          <Pencil data-icon="inline-start" />Edit dashboard
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Dashboard actions" title="Dashboard actions" disabled={busy || editing}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="[&_svg]:size-4">
          <DropdownMenuGroup>
            <DropdownMenuItem disabled={limitReached} onSelect={onNew}>
              <Plus />New dashboard
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!current?.capabilities.canCopy || limitReached} onSelect={onCopy}>
              <Copy />Copy dashboard
            </DropdownMenuItem>
          </DropdownMenuGroup>
          {!editing && current?.capabilities.canDelete && (
            <DropdownMenuGroup>
              <DropdownMenuItem className="text-[var(--destructive)]" onSelect={onDelete}>
                <Trash2 />Delete dashboard
              </DropdownMenuItem>
            </DropdownMenuGroup>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
