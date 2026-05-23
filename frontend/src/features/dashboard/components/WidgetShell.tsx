'use client';

import type { DashboardWidget } from '../types';

type Props = {
  widget: DashboardWidget;
  editMode: boolean;
  onOpenConfig: () => void;
  onRemove: () => void;
  loading?: boolean;
  error?: string;
  children: React.ReactNode;
};

export default function WidgetShell({
  widget,
  editMode,
  onOpenConfig,
  onRemove,
  loading,
  error,
  children,
}: Props) {
  return (
    <div className="h-full rounded-lg border border-[var(--hairline)] bg-[var(--surface-card)] shadow-sm flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--hairline-soft)]">
        <div className="flex items-center gap-2 min-w-0">
          {editMode && (
            <span className="drag-handle cursor-grab text-[var(--muted)] hover:text-[var(--ink)] select-none">
              ⠿
            </span>
          )}
          <h3 className="text-[var(--title-sm)] font-medium text-[var(--ink)] truncate">
            {widget.title}
          </h3>
        </div>
        {editMode && (
          <div className="flex items-center gap-1">
            <button
              onClick={onOpenConfig}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-strong)]"
              title="Configure"
            >
              ⚙
            </button>
            <button
              onClick={onRemove}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--semantic-error)] hover:bg-[var(--surface-strong)]"
              title="Remove"
            >
              ✕
            </button>
          </div>
        )}
      </div>
      <div className="flex-1 px-4 py-3 relative overflow-auto">
        {loading && !children && (
          <div className="flex items-center justify-center h-full">
            <div className="text-[var(--muted)] text-[var(--body-sm)]">Loading…</div>
          </div>
        )}
        {error && (
          <div className="flex flex-col items-center justify-center h-full gap-2">
            <p className="text-[var(--semantic-error)] text-[var(--body-sm)]">{error}</p>
            <button className="text-[var(--primary)] text-[var(--caption)] hover:underline">
              Retry
            </button>
          </div>
        )}
        {!error && children}
      </div>
    </div>
  );
}