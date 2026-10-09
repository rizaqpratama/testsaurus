'use client';
import {
  Copy,
  LayoutDashboard,
  Plus,
  Pencil,
  Trash2,
  Check,
} from 'lucide-react';
import type {
  DashboardList,
  ProjectDashboardDefinition,
} from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { Field, FieldLabel } from '@/components/ui/Field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
} from '@/components/ui/DropdownMenu';
export interface DashboardSidebarControlsProps {
  list: DashboardList;
  selected: number | null;
  current: ProjectDashboardDefinition | null;
  busy: boolean;
  editing: boolean;
  compact?: boolean;
  onSelect: (id: number) => void;
  onNew: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
}
export default function DashboardSidebarControls({
  list,
  selected,
  current,
  busy,
  editing,
  compact = false,
  onSelect,
  onNew,
  onCopy,
  onEdit,
  onDelete,
}: DashboardSidebarControlsProps) {
  const limitReached =
    list.dashboards.filter((d) => d.kind === 'personal').length >= 20;
  const actions = [
    {
      label: 'New dashboard',
      icon: Plus,
      disabled: busy || editing || limitReached,
      action: onNew,
    },
    {
      label: 'Copy dashboard',
      icon: Copy,
      disabled:
        busy || editing || !current?.capabilities.canCopy || limitReached,
      action: onCopy,
    },
    ...(!editing && current?.capabilities.canEdit
      ? [
          {
            label:
              current.kind === 'project_default'
                ? 'Edit shared default'
                : 'Edit dashboard',
            icon: Pencil,
            disabled: busy,
            action: onEdit,
          },
        ]
      : []),
    ...(!editing && current?.capabilities.canDelete
      ? [
          {
            label: 'Delete dashboard',
            icon: Trash2,
            disabled: busy,
            action: onDelete,
          },
        ]
      : []),
  ];
  if (compact)
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Dashboard choices and actions"
          >
            <LayoutDashboard />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="right"
          className="max-h-[80vh] max-w-72 overflow-y-auto"
        >
          <DropdownMenuGroup>
            {list.dashboards.map((d) => (
              <DropdownMenuItem
                key={d.id}
                disabled={busy}
                onSelect={() => onSelect(d.id)}
              >
                {d.id === selected && <Check />}
                <span>
                  {d.name} · {d.kind === 'personal' ? 'Private' : 'Shared'}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuGroup>
            {actions.map(({ label, icon: Icon, disabled, action }) => (
              <DropdownMenuItem
                key={label}
                disabled={disabled}
                onSelect={action}
              >
                <Icon />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  return (
    <div
      className="flex flex-col gap-3"
      aria-label="Dashboard choices and actions"
    >
      <Field>
        <FieldLabel htmlFor="dashboard-select">Dashboard</FieldLabel>
        <Select
          value={String(selected)}
          disabled={busy}
          onValueChange={(v) => onSelect(Number(v))}
        >
          <SelectTrigger id="dashboard-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {list.dashboards.map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {d.name} · {d.kind === 'personal' ? 'Private' : 'Shared'}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <div className="flex flex-col gap-1">
        {actions.map(({ label, icon: Icon, disabled, action }) => (
          <Button
            key={label}
            variant={label === 'Delete dashboard' ? 'destructive' : 'outline'}
            size="sm"
            className="justify-start"
            disabled={disabled}
            onClick={action}
          >
            <Icon data-icon="inline-start" />
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}
