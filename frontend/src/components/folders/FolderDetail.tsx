'use client';

import { useState, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import type { Folder, Tag, TestCase } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import { tagsApi } from '@/lib/api/tags';
import { ApiError } from '@/lib/api/client';
import { auditLogsApi } from '@/lib/api/audit-logs';
import type { EntityActors } from '@/lib/api/audit-logs';
import { parseFeatureFile } from '@/lib/gherkin';
import { resolveImportTag } from '@/lib/import-tags';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Modal from '@/components/ui/Modal';
import BulkActionBar from '@/components/test-cases/BulkActionBar';
import TestCaseSortControl from '@/components/test-cases/TestCaseSortControl';
import type { TestCaseSort } from '@/lib/api/test-cases';
import { cn } from '@/lib/cn';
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
  stale: 'Stale',
  skipped: 'Skipped',
  other: 'Other',
};

const AUTOMATION_COVERAGE_COLORS: Record<string, string> = {
  manual: '#c08532',
  auto: '#1f8a65',
  modified: '#f54e00',
  stale: '#c45c26',
  skipped: '#a09e96',
  other: '#8d8a7d',
};

interface FolderDetailProps {
  folder: Folder;
  testCases: TestCase[];
  projectId: number;
  /**
   * folderId -> test cases in that folder and everything beneath it. Optional so
   * the component still renders if the roll-up fetch failed; falls back to the
   * folder's own cases, which is what it showed before.
   */
  totalCounts?: Record<number, number>;
  /** Owned by the page (it owns the fetch); this component only renders the control. */
  sort?: TestCaseSort;
  onSortChange?: (next: TestCaseSort) => void;
  /**
   * Handed the full list in its new order after a drag. Only offered in Manual
   * sort with no active search — a filtered list is not the complete order.
   */
  onReorder?: (orderedCases: TestCase[]) => void;
  onFolderUpdated: (updated: Folder) => void;
  onFolderDeleted: (deleted: Folder) => void | Promise<void>;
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

export default function FolderDetail({ folder, testCases, projectId, totalCounts, sort, onSortChange, onReorder, onFolderUpdated, onFolderDeleted }: FolderDetailProps) {
  const router = useRouter();
  const subfolders = folder.children ?? [];
  const totalTestCases = totalCounts?.[folder.id] ?? testCases.length;
  const importRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const openModal = useAppStore((s) => s.openModal);
  const refreshFolders = useAppStore((s) => s.refreshFolders);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; backgroundUpdated: boolean } | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [importPickerOpen, setImportPickerOpen] = useState(false);
  const [dragOverImport, setDragOverImport] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [actors, setActors] = useState<EntityActors | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  // Dragging a selected row drags the whole selection, matching the tree
  // screen — anything else quietly drops all but the row under the pointer.
  const [draggedIds, setDraggedIds] = useState<Set<number> | null>(null);
  const [dropSlot, setDropSlot] = useState<{ index: number; edge: 'before' | 'after' } | null>(null);

  // Manual order only, and only over the complete list — a search-filtered view
  // has gaps, so an index-based reorder there would scramble the hidden rows.
  const canReorder = !!onReorder && sort?.sortBy === 'sequence' && searchQuery === '';

  const handleReorderDragStart = (tc: TestCase) => {
    setDraggedIds(selectedIds.has(tc.id) ? new Set(selectedIds) : new Set([tc.id]));
  };

  const handleReorderDrop = (targetIndex: number, edge: 'before' | 'after') => {
    if (!draggedIds || !onReorder) return;
    const target = testCases[targetIndex];
    // Dropping a block onto one of its own rows is a no-op, not an error.
    if (!target || draggedIds.has(target.id)) return;
    // A multi-drag inserts as one block, keeping its current relative order.
    const block = testCases.filter((t) => draggedIds.has(t.id));
    const remaining = testCases.filter((t) => !draggedIds.has(t.id));
    let insertAt = remaining.findIndex((t) => t.id === target.id);
    if (insertAt === -1) return;
    if (edge === 'after') insertAt += 1;
    onReorder([...remaining.slice(0, insertAt), ...block, ...remaining.slice(insertAt)]);
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelected = () => setSelectedIds(new Set());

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

  const importFeatureFile = async (file: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.feature')) {
      setImportError('Only .feature files are supported.');
      return;
    }
    if (importRef.current) importRef.current.value = '';

    setImporting(true);
    setImportPickerOpen(false);
    setDragOverImport(false);
    setImportResult(null);
    setImportError(null);

    try {
      const text = await file.text();
      const parsed = parseFeatureFile(text);
      if (parsed.scenarios.length === 0 || parsed.scenarios.some(scenario => !scenario.title)) {
        throw new Error('Feature imports require at least one named Scenario.');
      }

      let backgroundUpdated = false;
      if (parsed.background) {
        const res = await foldersApi.update(projectId, folder.id, { background: parsed.background });
        onFolderUpdated(res.data);
        backgroundUpdated = true;
      }

      const tagCache: Tag[] = (await tagsApi.listByProject(projectId)).data;
      const featureTags = await Promise.all(
        parsed.featureTags.map((name) => resolveImportTag(name, projectId, tagCache)),
      );
      const featureTagIds = featureTags.map((tag) => tag.id);

      for (const s of parsed.scenarios) {
        const scenarioTags = await Promise.all(
          s.tags.map((name) => resolveImportTag(name, projectId, tagCache)),
        );
        const tagIds = [...new Set([...featureTagIds, ...scenarioTags.map((tag) => tag.id)])];
        await testCasesApi.create(folder.id, {
          title: s.title,
          content: s.content,
          status: 'active',
          tagIds,
        });
      }

      setImportResult({ created: parsed.scenarios.length, backgroundUpdated });
      setImportDialogOpen(true);
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : 'Import failed. Make sure the file is a valid .feature file.';
      setImportError(message);
    } finally {
      setImporting(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await importFeatureFile(file);
  };

  const handleDeleteFolder = async () => {
    setDeleting(true);
    try {
      await foldersApi.delete(projectId, folder.id);
      refreshFolders();
      await onFolderDeleted(folder);
    } finally {
      setDeleting(false);
      setConfirmDeleteOpen(false);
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
                  onClick={() => {
                    setActionsOpen(false);
                    setImportError(null);
                    setImportPickerOpen(true);
                  }}
                  disabled={importing}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  {importing ? 'Importing…' : 'Import .feature'}
                </button>
                <button
                  type="button"
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[var(--destructive)] hover:bg-[var(--destructive)]/10 text-left"
                  onClick={() => {
                    setActionsOpen(false);
                    setConfirmDeleteOpen(true);
                  }}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /><line x1="10" x2="10" y1="11" y2="17" /><line x1="14" x2="14" y1="11" y2="17" />
                  </svg>
                  Delete
                </button>
              </div>
            )}
          </div>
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
        {/* Spelled out because the list below counts only this folder's own
            cases — two different numbers on one screen need saying apart. */}
        <span>
          <span className="text-[var(--muted-foreground)]">Test cases (incl. subfolders): </span>
          <span className="text-[var(--foreground)]">{totalTestCases}</span>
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
            {subfolders.map((sub) => {
              const subTotal = totalCounts?.[sub.id];
              return (
                <Link
                  key={sub.id}
                  href={`/projects/${projectId}/folders/${sub.id}`}
                  className="flex items-center gap-3 p-3 rounded-lg border border-[var(--border)] bg-[var(--surface-100)] hover:border-[var(--accent)] hover:shadow-sm transition-all group"
                >
                  <svg className="w-5 h-5 text-[var(--gold)] shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                  </svg>
                  <span className="flex-1 text-sm font-medium text-[var(--foreground)] group-hover:text-[var(--accent)] truncate">
                    {sub.name}
                  </span>
                  {subTotal !== undefined && subTotal > 0 && (
                    <span
                      className="shrink-0 text-xs tabular-nums text-[var(--muted-foreground)]"
                      title={`${subTotal} test case${subTotal === 1 ? '' : 's'} including subfolders`}
                    >
                      {subTotal}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Test Cases */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--foreground)] shrink-0">
            Test Cases <span className="font-normal text-[var(--muted-foreground)]">({testCases.length})</span>
          </h2>
          {sort && onSortChange && testCases.length > 0 && (
            <div className="ml-auto shrink-0">
              <TestCaseSortControl value={sort} onChange={onSortChange} />
            </div>
          )}
          {testCases.length > 0 && (
            <div className="relative w-64 shrink-0">
              <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted-foreground)] pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Search test cases…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-7 pr-7 py-1 text-sm bg-[var(--surface-200)] border border-[var(--border)] rounded-md text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] focus:border-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          )}
        </div>

        {(() => {
          const q = searchQuery.toLowerCase();
          const filtered = searchQuery
            ? testCases.filter((tc) =>
                tc.title.toLowerCase().includes(q) ||
                (tc.refId ?? `TC-${tc.id}`).toLowerCase().includes(q),
              )
            : testCases;

          if (testCases.length === 0) {
            return <p className="text-sm text-[var(--muted-foreground)] italic">No test cases in this folder yet.</p>;
          }
          if (filtered.length === 0) {
            return <p className="text-sm text-[var(--muted-foreground)] italic">No test cases match your search.</p>;
          }
          return (
          <div className="flex flex-col divide-y divide-[var(--border)] border border-[var(--border)] rounded-lg overflow-hidden">
            {filtered.map((tc, index) => (
              <div
                key={tc.id}
                draggable={canReorder}
                onDragStart={canReorder ? (e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  // Required by the HTML spec: an empty drag data store is
                  // aborted by Safari and Firefox (see ProjectTree).
                  e.dataTransfer.setData('text/plain', `tc-${tc.id}`);
                  handleReorderDragStart(tc);
                } : undefined}
                onDragEnd={canReorder ? () => { setDraggedIds(null); setDropSlot(null); } : undefined}
                onDragOver={canReorder && draggedIds !== null ? (e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = e.currentTarget.getBoundingClientRect();
                  const edge = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  setDropSlot({ index, edge });
                } : undefined}
                onDrop={canReorder && draggedIds !== null ? (e) => {
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const edge = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  handleReorderDrop(index, edge);
                  setDraggedIds(null);
                  setDropSlot(null);
                } : undefined}
                className={cn(
                  'flex items-start gap-3 px-4 py-2.5 bg-[var(--surface-100)] hover:bg-[var(--surface-300)] transition-colors group',
                  canReorder && 'cursor-grab active:cursor-grabbing',
                  draggedIds?.has(tc.id) && 'opacity-40',
                  // The insertion line — which edge of the hovered row the drop lands on.
                  dropSlot?.index === index && dropSlot.edge === 'before' && 'shadow-[inset_0_2px_0_var(--accent)]',
                  dropSlot?.index === index && dropSlot.edge === 'after' && 'shadow-[inset_0_-2px_0_var(--accent)]',
                )}
              >
                <button
                  type="button"
                  title={selectedIds.has(tc.id) ? 'Deselect' : 'Select'}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSelected(tc.id); }}
                  className={cn(
                    'shrink-0 w-4 h-4 mt-1 rounded border flex items-center justify-center transition-colors',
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
                  className="flex flex-col gap-1 flex-1 min-w-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-[var(--muted-foreground)] shrink-0 w-14">
                      {tc.refId ?? `TC-${tc.id}`}
                    </span>
                    <span className="flex-1 text-sm text-[var(--foreground)] truncate">{tc.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap pl-[68px]">
                    {tc.tags?.slice(0, 2).map((tag) => (
                      <Badge key={tag.id} label={tag.name} color={tag.color} className="text-[11px] px-2 py-0" />
                    ))}
                    <Badge
                      label={AUTOMATION_COVERAGE_LABELS[tc.automationTestCoverage] ?? 'Other'}
                      color={AUTOMATION_COVERAGE_COLORS[tc.automationTestCoverage] ?? AUTOMATION_COVERAGE_COLORS.other}
                      className="text-[11px] px-2 py-0"
                    />
                    <Badge label={tc.priority} color={PRIORITY_COLORS[tc.priority]} className="text-[11px] px-2 py-0" />
                    <Badge label={tc.status} color={STATUS_COLORS[tc.status]} className="text-[11px] px-2 py-0" />
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {new Date(tc.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </Link>
              </div>
            ))}
          </div>
          );
        })()}
      </div>

      <BulkActionBar
        selectedIds={selectedIds}
        onClear={clearSelected}
        onSelectAll={() => {
          const q = searchQuery.toLowerCase();
          const visible = searchQuery
            ? testCases.filter((tc) =>
                tc.title.toLowerCase().includes(q) ||
                (tc.refId ?? `TC-${tc.id}`).toLowerCase().includes(q),
              )
            : testCases;
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const tc of visible) next.add(tc.id);
            return next;
          });
        }}
        onRefresh={() => {
          router.refresh();
          refreshFolders();
        }}
        onDuplicated={(targetFolderId) => {
          // This screen only shows one folder, so copies sent elsewhere would
          // vanish on confirm. Follow them instead; staying put is right only
          // when they landed here.
          if (targetFolderId === folder.id) return;
          router.push(`/projects/${projectId}/folders/${targetFolderId}`);
        }}
        projectId={projectId}
        excludeFolderId={folder.id}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete folder?"
        description={`"${folder.name}" and all nested folders and test cases will be permanently deleted.`}
        loading={deleting}
        onConfirm={handleDeleteFolder}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <Modal
        open={importPickerOpen}
        onClose={() => {
          if (importing) return;
          setImportPickerOpen(false);
          setDragOverImport(false);
        }}
        title="Import .feature file"
        size="md"
      >
        <div className="flex flex-col gap-4">
          <input ref={importRef} type="file" accept=".feature" className="hidden" onChange={handleImport} />
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverImport(true);
            }}
            onDragLeave={() => setDragOverImport(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverImport(false);
              const file = e.dataTransfer.files?.[0];
              if (file) {
                void importFeatureFile(file);
              }
            }}
            className={`rounded-[var(--rounded-md)] border-2 border-dashed p-6 text-center transition-colors ${
              dragOverImport
                ? 'border-[var(--ring)] bg-[var(--surface-300)]'
                : 'border-[var(--hairline)] bg-[var(--canvas-soft)]'
            }`}
          >
            <p className="text-sm text-[var(--foreground)]">Drop a `.feature` file here</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">or use Browse to pick one from your computer</p>
            <div className="mt-4">
              <Button type="button" variant="outline" size="sm" onClick={() => importRef.current?.click()} disabled={importing}>
                Browse
              </Button>
            </div>
          </div>
          {importing && (
            <p className="text-sm text-[var(--muted-foreground)]">Importing file...</p>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setImportPickerOpen(false);
                setDragOverImport(false);
              }}
              disabled={importing}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>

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
    </div>
  );
}
