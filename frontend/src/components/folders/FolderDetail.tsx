'use client';

import { useState, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import { AlertTriangle, Circle } from 'lucide-react';
import type { Folder, TestCase } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import { auditLogsApi } from '@/lib/api/audit-logs';
import type { EntityActors } from '@/lib/api/audit-logs';
import { parseFeatureFile } from '@/lib/gherkin';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { cn } from '@/lib/cn';
import { PRIORITY_OPTIONS } from '@/lib/priority-options';
import { useAppStore } from '@/store';

const GherkinEditor = dynamic(() => import('@/components/editor/GherkinEditor'), { ssr: false });

const STATUS_COLORS: Record<string, string> = {
  draft: '#c08532',
  active: '#1f8a65',
  deprecated: '#cf2d56',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#a09e96',
  medium: '#c08532',
  high: '#f54e00',
  critical: '#cf2d56',
};

const AUTOMATION_COVERAGE_LABELS: Record<string, string> = {
  manual: 'Manual',
  auto: 'Auto',
  modified: 'Modified',
  skipped: 'Skipped',
  other: 'Other',
};

const AUTOMATION_COVERAGE_COLORS: Record<string, string> = {
  manual: '#c08532',
  auto: '#1f8a65',
  modified: '#f54e00',
  skipped: '#a09e96',
  other: '#8d8a7d',
};

interface FolderDetailProps {
  folder: Folder;
  testCases: TestCase[];
  projectId: number;
  onFolderUpdated: (updated: Folder) => void;
}

function DescriptionSection({
  folder,
  projectId,
  onSaved,
}: {
  folder: Folder;
  projectId: number;
  onSaved: (updated: Folder) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(folder.description ?? '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await foldersApi.update(projectId, folder.id, { description: draft });
      onSaved(res.data);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(folder.description ?? '');
    setEditing(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">Description</h2>
        {!editing && (
          <button
            type="button"
            onClick={() => { setDraft(folder.description ?? ''); setEditing(true); }}
            className="flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--accent)]"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            autoFocus
            placeholder="Write a description using Markdown..."
            className="w-full text-sm border border-[var(--border)] rounded-md px-3 py-2 bg-[var(--surface-100)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30 focus:border-[var(--accent)] resize-y font-mono"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="text-xs px-3 py-1.5 rounded-md border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--surface-300)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1.5 rounded-md bg-[var(--foreground)] text-[var(--background)] hover:bg-[var(--destructive)] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      ) : folder.description ? (
        <div className="prose prose-sm max-w-none text-[var(--muted-foreground)]
          prose-headings:text-[var(--foreground)]
          prose-a:text-[var(--accent)]
          prose-code:bg-[var(--surface-300)] prose-code:px-1 prose-code:rounded
          prose-pre:bg-[var(--surface-300)]
          prose-blockquote:border-[var(--accent)]">
          <ReactMarkdown>{folder.description}</ReactMarkdown>
        </div>
      ) : (
        <p className="text-sm text-[var(--muted-foreground)] italic">
          No description yet — click Edit to add context for this folder.
        </p>
      )}
    </div>
  );
}

function BackgroundSection({
  folder,
  projectId,
  onSaved,
}: {
  folder: Folder;
  projectId: number;
  onSaved: (updated: Folder) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(folder.background ?? '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await foldersApi.update(projectId, folder.id, { background: draft });
      onSaved(res.data);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(folder.background ?? '');
    setEditing(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Background</h2>
          <p className="text-xs text-[var(--muted-foreground)]">Shared preconditions — runs before every test case in this folder</p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() => { setDraft(folder.background ?? ''); setEditing(true); }}
            className="flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--accent)]"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <div className="border border-[var(--border)] rounded-lg overflow-hidden">
            <GherkinEditor value={draft} onChange={setDraft} />
          </div>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="text-xs px-3 py-1.5 rounded-md border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--surface-300)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1.5 rounded-md bg-[var(--foreground)] text-[var(--background)] hover:bg-[var(--destructive)] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      ) : folder.background ? (
        <pre className="text-sm font-mono bg-[var(--surface-100)] border border-[var(--border)] rounded-md px-4 py-3 text-[var(--foreground)] whitespace-pre-wrap overflow-x-auto">
          {folder.background}
        </pre>
      ) : (
        <p className="text-sm text-[var(--muted-foreground)] italic">
          No background yet — click Edit to add shared preconditions (Cucumber Background syntax).
        </p>
      )}
    </div>
  );
}

export default function FolderDetail({ folder, testCases, projectId, onFolderUpdated }: FolderDetailProps) {
  const router = useRouter();
  const subfolders = folder.children ?? [];
  const importRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const openModal = useAppStore((s) => s.openModal);
  const refreshFolders = useAppStore((s) => s.refreshFolders);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; backgroundUpdated: boolean } | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [actors, setActors] = useState<EntityActors | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
  const [prioritySaving, setPrioritySaving] = useState(false);
  const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [statusPickerOpen, setStatusPickerOpen] = useState(false);
  const [statusValue, setStatusValue] = useState<'draft' | 'active' | 'deprecated'>('draft');
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusUpdateSuccess, setStatusUpdateSuccess] = useState(false);

  const selectedPriorityOption = PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? PRIORITY_OPTIONS[1];

  const toggleSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelected = () => setSelectedIds(new Set());

  const handleBulkPriorityUpdate = async () => {
    if (selectedIds.size === 0) return;
    setPrioritySaving(true);
    try {
      for (const id of selectedIds) {
        await testCasesApi.update(id, { priority: priorityValue });
      }
      setPriorityPickerOpen(false);
      clearSelected();
      router.refresh();
      refreshFolders();
    } catch (err) {
      console.error('Bulk priority update failed:', err);
      setPriorityPickerOpen(false);
    } finally {
      setPrioritySaving(false);
    }
  };

  const handleBulkStatusUpdate = async () => {
    if (selectedIds.size === 0) return;
    setStatusSaving(true);
    try {
      await Promise.all(
        [...selectedIds].map((id) =>
          testCasesApi.update(id, { status: statusValue as 'draft' | 'active' | 'deprecated' })
        )
      );
      setStatusPickerOpen(false);
      clearSelected();
      setStatusUpdateSuccess(true);
      setTimeout(() => setStatusUpdateSuccess(false), 2000);
      router.refresh();
      refreshFolders();
    } catch (err) {
      console.error('Bulk status update failed:', err);
      setStatusPickerOpen(false);
    } finally {
      setStatusSaving(false);
    }
  };

  useEffect(() => {
    auditLogsApi.getEntityActors(projectId, 'Folder', folder.id).then((r) => setActors(r.data)).catch(() => {});
  }, [projectId, folder.id]);

  useEffect(() => {
    if (!actionsOpen) return;
    const handle = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [actionsOpen]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (importRef.current) importRef.current.value = '';

    setImporting(true);
    setImportResult(null);
    setImportError(null);

    try {
      const text = await file.text();
      const parsed = parseFeatureFile(text);

      let backgroundUpdated = false;
      if (parsed.background) {
        const res = await foldersApi.update(projectId, folder.id, { background: parsed.background });
        onFolderUpdated(res.data);
        backgroundUpdated = true;
      }

      for (const s of parsed.scenarios) {
        await testCasesApi.create(folder.id, { title: s.title, content: s.content, status: 'active' });
      }

      setImportResult({ created: parsed.scenarios.length, backgroundUpdated });
      setImportDialogOpen(true);
    } catch {
      setImportError('Import failed. Make sure the file is a valid .feature file.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[var(--surface-100)] flex items-center justify-center shrink-0 border border-[var(--border)]">
            <svg className="w-5 h-5 text-[var(--gold)]" fill="currentColor" viewBox="0 0 20 20">
              <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
            </svg>
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[var(--foreground)]">{folder.name}</h1>
            <button
              type="button"
              onClick={() => openModal('edit-folder', { projectId, folder })}
              className="flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--accent)]"
              aria-label="Edit folder name"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </button>
            {folder.parent && (
              <Link
                href={`/projects/${projectId}/folders/${folder.parent.id}`}
                className="text-sm text-[var(--accent)] hover:underline"
              >
                ↑ {folder.parent.name}
              </Link>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative" ref={dropdownRef}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActionsOpen((v) => !v)}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
              </svg>
              Actions
            </Button>
            {actionsOpen && (
              <div className="absolute right-0 top-full mt-1 z-50 w-48 rounded-md border border-[var(--border)] bg-[var(--popover)] shadow-lg py-1">
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                  onClick={() => { setActionsOpen(false); openModal('create-folder', { projectId, parentId: folder.id }); }}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                  </svg>
                  Add Folder
                </button>
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                  onClick={() => { setActionsOpen(false); openModal('move-item', { itemType: 'folder', itemId: folder.id, projectId, excludeFolderId: folder.id }); }}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                  </svg>
                  Move
                </button>
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                  onClick={() => { setActionsOpen(false); openModal('generate-from-jira', { projectId, folderId: folder.id }); }}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-8l-1-1m-3 3l-1-1m-3 3l-1-1" />
                  </svg>
                  Generate
                </button>
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                  onClick={() => { setActionsOpen(false); importRef.current?.click(); }}
                  disabled={importing}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  {importing ? 'Importing…' : 'Import .feature'}
                </button>
              </div>
            )}
          </div>
          <input ref={importRef} type="file" accept=".feature" className="hidden" onChange={handleImport} />
          <Link href={`/projects/${projectId}/test-cases/new?folderId=${folder.id}`}>
            <Button size="sm" variant="cta">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              New Test Case
            </Button>
          </Link>
        </div>
      </div>

      {importError && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[var(--destructive)]/10 border border-[var(--destructive)]/20">
          <svg className="w-4 h-4 text-[var(--destructive)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-sm text-[var(--destructive)] flex-1">{importError}</p>
          <button type="button" onClick={() => setImportError(null)} className="text-[var(--destructive)] hover:text-[var(--foreground)]">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}

      {/* Metadata strip */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--muted-foreground)] pb-4 border-b border-[var(--border)]">
        <span>
          <span className="text-[var(--muted-foreground)]">Parent: </span>
          {folder.parent ? (
            <Link href={`/projects/${projectId}/folders/${folder.parent.id}`} className="text-[var(--accent)] hover:underline">
              {folder.parent.name}
            </Link>
          ) : (
            <span className="text-[var(--foreground)]">Root</span>
          )}
        </span>
        <span>
          <span className="text-[var(--muted-foreground)]">Subfolders: </span>
          <span className="text-[var(--foreground)]">{subfolders.length}</span>
        </span>
        <span>
          <span className="text-[var(--muted-foreground)]">Test cases: </span>
          <span className="text-[var(--foreground)]">{testCases.length}</span>
        </span>
        <span>
          <span className="text-[var(--muted-foreground)]">Created: </span>
          <span className="text-[var(--foreground)]">{new Date(folder.createdAt).toLocaleDateString()}</span>
          {actors?.createdBy && (
            <span className="text-[var(--muted-foreground)]"> by {actors.createdBy.name}</span>
          )}
        </span>
        <span>
          <span className="text-[var(--muted-foreground)]">Updated: </span>
          <span className="text-[var(--foreground)]">{new Date(folder.updatedAt).toLocaleDateString()}</span>
          {actors?.updatedBy && (
            <span className="text-[var(--muted-foreground)]"> by {actors.updatedBy.name}</span>
          )}
        </span>
      </div>

      {/* Description */}
      <DescriptionSection folder={folder} projectId={projectId} onSaved={onFolderUpdated} />

      {/* Background */}
      <BackgroundSection folder={folder} projectId={projectId} onSaved={onFolderUpdated} />

      {/* Subfolders */}
      {subfolders.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            Subfolders <span className="font-normal text-[var(--muted-foreground)]">({subfolders.length})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subfolders.map((sub) => (
              <Link
                key={sub.id}
                href={`/projects/${projectId}/folders/${sub.id}`}
                className="flex items-center gap-3 p-3 rounded-lg border border-[var(--border)] bg-[var(--surface-100)] hover:border-[var(--accent)] hover:shadow-sm transition-all group"
              >
                <svg className="w-5 h-5 text-[var(--gold)] shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                </svg>
                <span className="text-sm font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] truncate">
                  {sub.name}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Test Cases */}
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">
          Test Cases <span className="font-normal text-[var(--muted-foreground)]">({testCases.length})</span>
        </h2>

        {testCases.length === 0 ? (
          <p className="text-sm text-[var(--muted-foreground)] italic">No test cases in this folder yet.</p>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--border)] border border-[var(--border)] rounded-lg overflow-hidden">
            {testCases.map((tc) => (
              <div
                key={tc.id}
                className="flex items-center gap-3 px-4 py-2.5 bg-[var(--surface-100)] hover:bg-[var(--surface-300)] transition-colors group"
              >
                <button
                  type="button"
                  title={selectedIds.has(tc.id) ? 'Deselect' : 'Select'}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSelected(tc.id); }}
                  className={cn(
                    'shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors',
                    selectedIds.has(tc.id)
                      ? 'border-[var(--accent)] bg-[var(--accent)]'
                      : 'border-[var(--border-medium)] bg-[var(--surface-100)] opacity-0 group-hover:opacity-100',
                  )}
                >
                  {selectedIds.has(tc.id) && (
                    <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>

                <Link
                  href={`/projects/${projectId}/test-cases/${tc.id}`}
                  className="flex items-center gap-3 flex-1 min-w-0"
                >
                  <span className="font-mono text-xs text-[var(--muted-foreground)] shrink-0 w-14">
                    {tc.refId ?? `TC-${tc.id}`}
                  </span>
                  <span className="flex-1 text-sm text-[var(--foreground)] truncate">{tc.title}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {tc.tags?.slice(0, 2).map((tag) => (
                      <Badge key={tag.id} label={tag.name} color={tag.color} />
                    ))}
                    <Badge
                      label={AUTOMATION_COVERAGE_LABELS[tc.automationTestCoverage] ?? 'Other'}
                      color={AUTOMATION_COVERAGE_COLORS[tc.automationTestCoverage] ?? AUTOMATION_COVERAGE_COLORS.other}
                    />
                    <Badge label={tc.priority} color={PRIORITY_COLORS[tc.priority]} />
                    <Badge label={tc.status} color={STATUS_COLORS[tc.status]} />
                    <span className="text-xs text-[var(--muted-foreground)] w-20 text-right">
                      {new Date(tc.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedIds.size > 0 && (
        <div className="sticky bottom-0 z-20 flex items-center gap-3 px-3 py-2 bg-[var(--surface-300)]/85 backdrop-blur-sm border-t border-[var(--border-medium)] rounded-b-lg mt-1 shadow-[0_-8px_20px_rgba(0,0,0,0.08)]">
          {statusUpdateSuccess ? (
            <span className="text-sm font-medium text-[var(--success)] flex-1">Updated!</span>
          ) : (
            <span className="text-sm font-medium text-[var(--accent)] flex-1">
              {selectedIds.size} test case{selectedIds.size !== 1 ? 's' : ''} selected
            </span>
          )}
          <Button
            size="xs"
            variant="outline"
            onClick={() => setPriorityPickerOpen(true)}
          >
            <AlertTriangle className="size-3.5" />
            Priority…
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => setStatusPickerOpen(true)}
          >
            <Circle className="size-3.5" />
            Status…
          </Button>
          <button
            type="button"
            onClick={clearSelected}
            className="text-xs text-[var(--accent)] hover:text-[var(--destructive)]"
          >
            Clear
          </button>
        </div>
      )}

      <Modal
        open={importDialogOpen && importResult !== null}
        onClose={() => {
          setImportDialogOpen(false);
          setImportResult(null);
          router.refresh();
        }}
        title="Import complete"
        size="sm"
      >
        {importResult && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-[var(--foreground)]">
              <strong>{importResult.created}</strong> test case
              {importResult.created !== 1 ? 's' : ''} imported successfully
              {importResult.backgroundUpdated ? ', and Background was updated.' : '.'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setImportDialogOpen(false);
                  setImportResult(null);
                  router.refresh();
                }}
              >
                Close
              </Button>
              <Button
                onClick={() => {
                  setImportDialogOpen(false);
                  setImportResult(null);
                  router.push(`/projects/${projectId}/folders/${folder.id}`);
                }}
              >
                Go to test
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={priorityPickerOpen}
        onClose={() => setPriorityPickerOpen(false)}
        title={`Set priority for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Priority</label>
            <Select value={priorityValue} onValueChange={(value) => setPriorityValue(value as any)}>
              <SelectTrigger className="h-9 w-full bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedPriorityOption.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedPriorityOption.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {PRIORITY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <option.icon className="size-4 text-[var(--muted-foreground)]" />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setPriorityPickerOpen(false)} disabled={prioritySaving}>Cancel</Button>
            <Button onClick={handleBulkPriorityUpdate} disabled={prioritySaving || selectedIds.size === 0}>
              {prioritySaving ? 'Updating…' : 'Update Priority'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={statusPickerOpen}
        onClose={() => setStatusPickerOpen(false)}
        title={`Set status for ${selectedIds.size} test case${selectedIds.size !== 1 ? 's' : ''}`}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Status</label>
            <Select value={statusValue} onValueChange={(value) => setStatusValue(value as any)}>
              <SelectTrigger className="h-9 w-full bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="size-3 rounded-full"
                      style={{ backgroundColor: STATUS_COLORS[statusValue] }}
                    />
                    <span className="capitalize">{statusValue}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {[
                  { value: 'draft', label: 'Draft' },
                  { value: 'active', label: 'Active' },
                  { value: 'deprecated', label: 'Deprecated' },
                ].map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="size-3 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS[option.value] }}
                      />
                      <span>{option.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setStatusPickerOpen(false)} disabled={statusSaving}>
              Cancel
            </Button>
            <Button onClick={handleBulkStatusUpdate} disabled={statusSaving || selectedIds.size === 0}>
              {statusSaving ? 'Updating…' : 'Update Status'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
