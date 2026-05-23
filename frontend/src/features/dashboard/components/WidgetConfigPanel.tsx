'use client';

import { useState } from 'react';
import type { DashboardWidget } from '../types';

type Props = {
  widget: DashboardWidget;
  onSave: (widgetId: string, updates: Partial<DashboardWidget>) => void;
  onRemove: (widgetId: string) => void;
  onClose: () => void;
};

export default function WidgetConfigPanel({ widget, onSave, onRemove, onClose }: Props) {
  const [title, setTitle] = useState(widget.title);
  const [projectId, setProjectId] = useState(widget.config.filters?.projectId ?? '');
  const [moduleId, setModuleId] = useState(widget.config.filters?.moduleId ?? '');
  const [tags, setTags] = useState(widget.config.filters?.tags?.join(', ') ?? '');

  function handleSave() {
    const updates: Partial<DashboardWidget> = {
      title,
      config: {
        ...widget.config,
        filters: {
          ...widget.config.filters,
          projectId: projectId || undefined,
          moduleId: moduleId || undefined,
          tags: tags ? tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
        },
      },
    };
    onSave(widget.id, updates);
  }

  function handleRemove() {
    onRemove(widget.id);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative w-full max-w-sm bg-[var(--surface-card)] shadow-xl overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--hairline)]">
          <h2 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Configure Widget</h2>
          <button
            onClick={onClose}
            className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)]"
          >
            ✕
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-[var(--caption)] font-medium text-[var(--muted)] mb-1">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-[var(--hairline)] bg-[var(--canvas)] text-[var(--ink)] text-[var(--body-sm)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
          <div>
            <label className="block text-[var(--caption)] font-medium text-[var(--muted)] mb-1">
              Project filter
            </label>
            <input
              type="text"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="Project ID"
              className="w-full px-3 py-2 rounded-md border border-[var(--hairline)] bg-[var(--canvas)] text-[var(--ink)] text-[var(--body-sm)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
          <div>
            <label className="block text-[var(--caption)] font-medium text-[var(--muted)] mb-1">
              Module filter
            </label>
            <input
              type="text"
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              placeholder="Module ID"
              className="w-full px-3 py-2 rounded-md border border-[var(--hairline)] bg-[var(--canvas)] text-[var(--ink)] text-[var(--body-sm)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
          <div>
            <label className="block text-[var(--caption)] font-medium text-[var(--muted)] mb-1">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="tag1, tag2"
              className="w-full px-3 py-2 rounded-md border border-[var(--hairline)] bg-[var(--canvas)] text-[var(--ink)] text-[var(--body-sm)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-[var(--hairline)] space-y-2">
          <button
            onClick={handleSave}
            className="w-full px-4 py-2 rounded-md bg-[var(--primary)] text-[var(--on-primary)] text-[var(--body-sm)] font-medium hover:bg-[var(--primary-active)]"
          >
            Save
          </button>
          <button
            onClick={handleRemove}
            className="w-full px-4 py-2 rounded-md text-[var(--semantic-error)] text-[var(--body-sm)] border border-[var(--hairline)] hover:bg-[var(--surface-strong)]"
          >
            Remove Widget
          </button>
        </div>
      </div>
    </div>
  );
}