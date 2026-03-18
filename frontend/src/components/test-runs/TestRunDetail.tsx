'use client';

import { useState, useRef, useCallback } from 'react';
import type { TestRun, TestRunItem, TestRunArtifact, ExecutionStatus, TestRunStatus } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import Button from '@/components/ui/Button';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

// ─── Status config ────────────────────────────────────────────────────────────

const EXEC_OPTIONS: { value: ExecutionStatus; label: string; color: string }[] = [
  { value: 'not_executed', label: 'Not Executed', color: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400' },
  { value: 'passed', label: 'Passed', color: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' },
  { value: 'failed', label: 'Failed', color: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' },
  { value: 'skipped', label: 'Skipped', color: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' },
  { value: 'error', label: 'Error', color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400' },
  { value: 'other', label: 'Other', color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400' },
];

const RUN_STATUS_OPTIONS: { value: TestRunStatus; label: string }[] = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

const execColor = (status: ExecutionStatus) =>
  EXEC_OPTIONS.find((o) => o.value === status)?.color ?? EXEC_OPTIONS[0].color;

// ─── Artifact row ─────────────────────────────────────────────────────────────

function ArtifactRow({
  artifact,
  onDelete,
}: {
  artifact: TestRunArtifact;
  onDelete: (id: number) => void;
}) {
  const url = `${BASE_URL.replace('/api/v1', '')}/uploads/${artifact.storedName}`;
  const sizeLabel =
    artifact.size < 1024
      ? `${artifact.size} B`
      : artifact.size < 1024 * 1024
      ? `${(artifact.size / 1024).toFixed(1)} KB`
      : `${(artifact.size / 1024 / 1024).toFixed(1)} MB`;

  return (
    <div className="flex items-center gap-2 py-1 px-2 rounded bg-gray-50 dark:bg-gray-700/50 text-xs">
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-gray-400">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
      </svg>
      <a href={url} target="_blank" rel="noopener noreferrer" className="flex-1 truncate text-blue-600 dark:text-blue-400 hover:underline">
        {artifact.originalName}
      </a>
      <span className="text-gray-400 shrink-0">{sizeLabel}</span>
      <button type="button" onClick={() => onDelete(artifact.id)} className="text-gray-400 hover:text-red-500 shrink-0">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}

// ─── Item row ─────────────────────────────────────────────────────────────────

function ItemRow({
  item,
  onUpdate,
}: {
  item: TestRunItem;
  onUpdate: (id: number, patch: Partial<TestRunItem>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleStatusChange = async (status: ExecutionStatus) => {
    try {
      const res = await testRunsApi.updateItem(item.id, { executionStatus: status });
      onUpdate(item.id, res.data);
    } catch {}
  };

  const handleAssignedTo = useCallback(
    async (e: React.FocusEvent<HTMLInputElement>) => {
      const val = e.target.value.trim();
      if (val === (item.assignedTo ?? '')) return;
      try {
        const res = await testRunsApi.updateItem(item.id, { assignedTo: val || '' });
        onUpdate(item.id, res.data);
      } catch {}
    },
    [item.id, item.assignedTo, onUpdate],
  );

  const handleNotes = useCallback(
    async (e: React.FocusEvent<HTMLTextAreaElement>) => {
      const val = e.target.value;
      if (val === (item.notes ?? '')) return;
      try {
        const res = await testRunsApi.updateItem(item.id, { notes: val });
        onUpdate(item.id, res.data);
      } catch {}
    },
    [item.id, item.notes, onUpdate],
  );

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await testRunsApi.uploadArtifact(item.id, file);
      onUpdate(item.id, { artifacts: [...item.artifacts, res.data] });
    } catch {}
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleDeleteArtifact = async (artifactId: number) => {
    try {
      await testRunsApi.deleteArtifact(artifactId);
      onUpdate(item.id, {
        artifacts: item.artifacts.filter((a) => a.id !== artifactId),
      });
    } catch {}
  };

  const tc = item.testCase;
  const statusOpt = EXEC_OPTIONS.find((o) => o.value === item.executionStatus) ?? EXEC_OPTIONS[0];

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
      {/* Main row */}
      <div className="flex items-center gap-3 px-3 py-2 bg-white dark:bg-gray-800">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 shrink-0"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${expanded ? 'rotate-90' : ''}`}>
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>

        <span className="text-xs font-mono text-gray-400 shrink-0">{tc?.refId}</span>
        <span className="text-sm text-gray-800 dark:text-gray-200 flex-1 truncate">{tc?.title}</span>

        {/* Assigned to */}
        <input
          type="text"
          defaultValue={item.assignedTo ?? ''}
          onBlur={handleAssignedTo}
          placeholder="Assignee"
          className="hidden sm:block w-28 rounded border border-gray-200 dark:border-gray-600 bg-transparent px-2 py-0.5 text-xs text-gray-600 dark:text-gray-400 placeholder-gray-300 dark:placeholder-gray-600 focus:border-gray-400 focus:outline-none"
        />

        {/* Status selector */}
        <select
          value={item.executionStatus}
          onChange={(e) => handleStatusChange(e.target.value as ExecutionStatus)}
          className={`rounded-full px-2 py-0.5 text-xs font-medium border-0 outline-none cursor-pointer ${statusOpt.color}`}
        >
          {EXEC_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Artifact count / upload */}
        <button
          type="button"
          onClick={() => { setExpanded(true); fileRef.current?.click(); }}
          className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 shrink-0"
          title="Upload artifact"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
          {item.artifacts.length > 0 && <span>{item.artifacts.length}</span>}
        </button>
        <input ref={fileRef} type="file" className="hidden" onChange={handleUpload} />
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-gray-100 dark:border-gray-700 px-3 py-3 space-y-3 bg-gray-50 dark:bg-gray-800/50">
          {/* Assignee (mobile) */}
          <div className="sm:hidden space-y-1">
            <label className="text-xs text-gray-500 dark:text-gray-400">Assigned to</label>
            <input
              type="text"
              defaultValue={item.assignedTo ?? ''}
              onBlur={handleAssignedTo}
              placeholder="Assignee name"
              className="w-full rounded border border-gray-200 dark:border-gray-600 bg-transparent px-2 py-1 text-sm focus:border-gray-400 focus:outline-none dark:text-gray-300"
            />
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-xs text-gray-500 dark:text-gray-400">Notes</label>
            <textarea
              defaultValue={item.notes ?? ''}
              onBlur={handleNotes}
              placeholder="Add notes…"
              rows={3}
              className="w-full rounded border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm resize-none focus:border-gray-400 focus:outline-none dark:text-gray-300"
            />
          </div>

          {/* Artifacts */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs text-gray-500 dark:text-gray-400">Artifacts</label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? 'Uploading…' : '+ Upload'}
              </Button>
            </div>
            {item.artifacts.length === 0 ? (
              <p className="text-xs text-gray-400">No attachments yet.</p>
            ) : (
              <div className="space-y-1">
                {item.artifacts.map((a) => (
                  <ArtifactRow key={a.id} artifact={a} onDelete={handleDeleteArtifact} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

interface Props {
  run: TestRun;
}

export default function TestRunDetail({ run: initialRun }: Props) {
  const [run, setRun] = useState<TestRun>(initialRun);
  const [editingName, setEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(run.name);

  const handleStatusChange = async (status: TestRunStatus) => {
    try {
      const res = await testRunsApi.update(run.id, { status });
      setRun((r) => ({ ...r, status: res.data.status }));
    } catch {}
  };

  const handleNameBlur = async () => {
    setEditingName(false);
    if (nameVal.trim() && nameVal.trim() !== run.name) {
      try {
        const res = await testRunsApi.update(run.id, { name: nameVal.trim() });
        setRun((r) => ({ ...r, name: res.data.name }));
      } catch {}
    }
  };

  const handleItemUpdate = useCallback((itemId: number, patch: Partial<TestRunItem>) => {
    setRun((r) => ({
      ...r,
      items: r.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      ),
    }));
  }, []);

  // Group items by folder
  const byFolder = run.items.reduce(
    (acc, item) => {
      const folderName = item.testCase?.folder?.name ?? 'Uncategorized';
      const folderId = item.testCase?.folderId ?? 0;
      const key = String(folderId);
      if (!acc[key]) acc[key] = { name: folderName, items: [] };
      acc[key].items.push(item);
      return acc;
    },
    {} as Record<string, { name: string; items: TestRunItem[] }>,
  );

  // Progress summary
  const total = run.items.length;
  const counts = run.items.reduce(
    (acc, item) => { acc[item.executionStatus] = (acc[item.executionStatus] || 0) + 1; return acc; },
    {} as Record<string, number>,
  );
  const executed = total - (counts.not_executed || 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          {editingName ? (
            <input
              autoFocus
              value={nameVal}
              onChange={(e) => setNameVal(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={(e) => { if (e.key === 'Enter') handleNameBlur(); if (e.key === 'Escape') { setNameVal(run.name); setEditingName(false); } }}
              className="text-2xl font-bold bg-transparent border-b-2 border-blue-500 outline-none text-gray-900 dark:text-gray-100 flex-1"
            />
          ) : (
            <h1
              className="text-2xl font-bold text-gray-900 dark:text-gray-100 cursor-pointer hover:opacity-80"
              onClick={() => setEditingName(true)}
              title="Click to edit"
            >
              {run.name}
            </h1>
          )}

          <select
            value={run.status}
            onChange={(e) => handleStatusChange(e.target.value as TestRunStatus)}
            className="rounded-full px-3 py-1 text-sm font-medium border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 cursor-pointer outline-none"
          >
            {RUN_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        {run.description && (
          <p className="text-sm text-gray-500 dark:text-gray-400">{run.description}</p>
        )}

        {/* Progress summary */}
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="text-gray-600 dark:text-gray-400">
            <strong>{executed}</strong>/{total} executed
          </span>
          {EXEC_OPTIONS.filter((o) => o.value !== 'not_executed' && counts[o.value]).map((opt) => (
            <span key={opt.value} className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${opt.color}`}>
              {counts[opt.value]} {opt.label}
            </span>
          ))}
        </div>

        {total > 0 && (
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
            {EXEC_OPTIONS.map((opt) =>
              counts[opt.value] ? (
                <div
                  key={opt.value}
                  className={`${opt.color.split(' ')[0].replace('bg-', 'bg-').replace('-100', '-500').replace('/30', '')} transition-all`}
                  style={{ width: `${(counts[opt.value] / total) * 100}%` }}
                />
              ) : null,
            )}
          </div>
        )}
      </div>

      {/* Items grouped by folder */}
      {Object.entries(byFolder).map(([folderId, group]) => (
        <div key={folderId} className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            {group.name}
          </h2>
          <div className="space-y-1.5">
            {group.items.map((item) => (
              <ItemRow key={item.id} item={item} onUpdate={handleItemUpdate} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
