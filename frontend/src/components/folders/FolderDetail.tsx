'use client';

import { useState, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import type { Folder, TestCase } from '@/types';
import { foldersApi } from '@/lib/api/folders';
import { testCasesApi } from '@/lib/api/test-cases';
import { auditLogsApi } from '@/lib/api/audit-logs';
import type { EntityActors } from '@/lib/api/audit-logs';
import { parseFeatureFile } from '@/lib/gherkin';
import { ArrowLeftRight, Sparkles, Upload, Plus, FolderPlus, X } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { useAppStore } from '@/store';

const GherkinEditor = dynamic(() => import('@/components/editor/GherkinEditor'), { ssr: false });

const STATUS_COLORS: Record<string, string> = {
  draft: '#94a3b8',
  active: '#22c55e',
  deprecated: '#f97316',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#94a3b8',
  medium: '#3b82f6',
  high: '#f59e0b',
  critical: '#ef4444',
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
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Description</h2>
        {!editing && (
          <button
            type="button"
            onClick={() => { setDraft(folder.description ?? ''); setEditing(true); }}
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-indigo-500 dark:hover:text-indigo-400"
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
            className="w-full text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y font-mono"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="text-xs px-3 py-1.5 rounded-md border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      ) : folder.description ? (
        <div className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-gray-300
          prose-headings:text-gray-900 dark:prose-headings:text-gray-100
          prose-a:text-indigo-600 dark:prose-a:text-indigo-400
          prose-code:bg-gray-100 dark:prose-code:bg-gray-800 prose-code:px-1 prose-code:rounded
          prose-pre:bg-gray-100 dark:prose-pre:bg-gray-800
          prose-blockquote:border-indigo-300 dark:prose-blockquote:border-indigo-700">
          <ReactMarkdown>{folder.description}</ReactMarkdown>
        </div>
      ) : (
        <p className="text-sm text-gray-400 dark:text-gray-500 italic">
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
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Background</h2>
          <p className="text-xs text-gray-400 dark:text-gray-500">Shared preconditions — runs before every test case in this folder</p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() => { setDraft(folder.background ?? ''); setEditing(true); }}
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-indigo-500 dark:hover:text-indigo-400"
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
          <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
            <GherkinEditor value={draft} onChange={setDraft} />
          </div>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={handleCancel}
              className="text-xs px-3 py-1.5 rounded-md border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      ) : folder.background ? (
        <pre className="text-sm font-mono bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-3 text-gray-800 dark:text-gray-200 whitespace-pre-wrap overflow-x-auto">
          {folder.background}
        </pre>
      ) : (
        <p className="text-sm text-gray-400 dark:text-gray-500 italic">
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
  const openModal = useAppStore((s) => s.openModal);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; backgroundUpdated: boolean } | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [actors, setActors] = useState<EntityActors | null>(null);

  useEffect(() => {
    auditLogsApi.getEntityActors(projectId, 'Folder', folder.id).then((r) => setActors(r.data)).catch(() => {});
  }, [projectId, folder.id]);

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
          <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5 text-amber-500" fill="currentColor" viewBox="0 0 20 20">
              <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">{folder.name}</h1>
            {folder.parent && (
              <Link
                href={`/projects/${projectId}/folders/${folder.parent.id}`}
                className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                ↑ {folder.parent.name}
              </Link>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openModal('move-item', { itemType: 'folder', itemId: folder.id, projectId, excludeFolderId: folder.id })}
          >
            <ArrowLeftRight />
            Move
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="border-brand-200 text-brand-600 hover:bg-brand-50 hover:border-brand-300 dark:border-brand-800/50 dark:text-brand-400 dark:hover:bg-brand-900/20"
            onClick={() => openModal('generate-from-jira', { projectId, folderId: folder.id })}
          >
            <Sparkles />
            Generate
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={importing}
            onClick={() => importRef.current?.click()}
          >
            <Upload />
            {importing ? 'Importing…' : 'Import .feature'}
          </Button>
          <input ref={importRef} type="file" accept=".feature" className="hidden" onChange={handleImport} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => openModal('create-folder', { projectId, parentId: folder.id })}
          >
            <FolderPlus />
            New Subfolder
          </Button>
          <Button size="sm" asChild>
            <Link href={`/projects/${projectId}/test-cases/new?folderId=${folder.id}`}>
              <Plus />
              New Test Case
            </Link>
          </Button>
        </div>
      </div>

      {importError && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-md bg-destructive/10 border border-destructive/30 text-destructive">
          <p className="text-sm flex-1">{importError}</p>
          <Button variant="ghost" size="icon-sm" onClick={() => setImportError(null)}>
            <X />
          </Button>
        </div>
      )}

      {/* Metadata strip */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 dark:text-gray-400 pb-4 border-b border-gray-100 dark:border-gray-800">
        <span>
          <span className="text-gray-400 dark:text-gray-500">Parent: </span>
          {folder.parent ? (
            <Link href={`/projects/${projectId}/folders/${folder.parent.id}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">
              {folder.parent.name}
            </Link>
          ) : (
            <span className="text-gray-600 dark:text-gray-300">Root</span>
          )}
        </span>
        <span>
          <span className="text-gray-400 dark:text-gray-500">Subfolders: </span>
          <span className="text-gray-600 dark:text-gray-300">{subfolders.length}</span>
        </span>
        <span>
          <span className="text-gray-400 dark:text-gray-500">Test cases: </span>
          <span className="text-gray-600 dark:text-gray-300">{testCases.length}</span>
        </span>
        <span>
          <span className="text-gray-400 dark:text-gray-500">Created: </span>
          <span className="text-gray-600 dark:text-gray-300">{new Date(folder.createdAt).toLocaleDateString()}</span>
          {actors?.createdBy && (
            <span className="text-gray-400 dark:text-gray-500"> by {actors.createdBy.name}</span>
          )}
        </span>
        <span>
          <span className="text-gray-400 dark:text-gray-500">Updated: </span>
          <span className="text-gray-600 dark:text-gray-300">{new Date(folder.updatedAt).toLocaleDateString()}</span>
          {actors?.updatedBy && (
            <span className="text-gray-400 dark:text-gray-500"> by {actors.updatedBy.name}</span>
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
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            Subfolders <span className="font-normal text-gray-400 dark:text-gray-500">({subfolders.length})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subfolders.map((sub) => (
              <Link
                key={sub.id}
                href={`/projects/${projectId}/folders/${sub.id}`}
                className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-sm transition-all group"
              >
                <svg className="w-5 h-5 text-amber-400 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                </svg>
                <span className="text-sm font-medium text-gray-800 dark:text-gray-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                  {sub.name}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Test Cases */}
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
          Test Cases <span className="font-normal text-gray-400 dark:text-gray-500">({testCases.length})</span>
        </h2>

        {testCases.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500 italic">No test cases in this folder yet.</p>
        ) : (
          <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
            {testCases.map((tc) => (
              <Link
                key={tc.id}
                href={`/projects/${projectId}/test-cases/${tc.id}`}
                className="flex items-center gap-3 px-4 py-2.5 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                <span className="font-mono text-xs text-gray-400 dark:text-gray-600 shrink-0 w-14">
                  {tc.refId ?? `TC-${tc.id}`}
                </span>
                <span className="flex-1 text-sm text-gray-800 dark:text-gray-200 truncate">{tc.title}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {tc.tags?.slice(0, 2).map((tag) => (
                    <Badge key={tag.id} label={tag.name} color={tag.color} />
                  ))}
                  <Badge label={tc.priority} color={PRIORITY_COLORS[tc.priority]} />
                  <Badge label={tc.status} color={STATUS_COLORS[tc.status]} />
                  <span className="text-xs text-gray-400 dark:text-gray-600 w-20 text-right">
                    {new Date(tc.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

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
            <p className="text-sm text-gray-700 dark:text-gray-300">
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
