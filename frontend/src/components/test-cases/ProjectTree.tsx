'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, FolderPlus, Sparkles } from 'lucide-react';
import type { Folder, TestCase } from '@/types';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import FolderForm from '@/components/folders/FolderForm';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import type { Tag } from '@/types';
import { useAppStore } from '@/store';

interface SelectionInfo {
  type: 'folder' | 'tc';
  id: number;
  parentFolderId: number | null;
}

interface DragState {
  items: SelectionInfo[];
}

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

interface ParsedScenario {
  title: string;
  content: string;
  tags: string[];
}

interface ParsedFeature {
  featureName: string;
  featureTags: string[];
  scenarios: ParsedScenario[];
}

interface ImportSummary {
  importedCount: number;
  targetFolderId: number;
}

/** Collect @tag names from lines immediately above `endIdx` (stops at first non-tag/non-blank line). */
function extractTagLines(lines: string[], endIdx: number): string[] {
  const tags: string[] = [];
  for (let i = endIdx - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('@')) {
      const matches = trimmed.match(/@[\w.:-]+/g) ?? [];
      tags.unshift(...matches.map((t) => t.slice(1)));
    } else if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    } else {
      break;
    }
  }
  return tags;
}

const TAG_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6'];

function tagColor(name: string): string {
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) & 0xffffffff;
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length];
}

/** Find or create a tag by name, mutating `cache` with newly created tags. */
async function resolveTag(name: string, projectId: number, cache: Tag[]): Promise<Tag> {
  const existing = cache.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const res = await tagsApi.create(projectId, { name, color: tagColor(name) });
  cache.push(res.data);
  return res.data;
}

function parseFeatureFile(rawContent: string, filename: string): ParsedFeature {
  const lines = rawContent.split('\n');

  // Find Feature line
  const featureLineIdx = lines.findIndex((l) => /^\s*Feature\s*:/i.test(l));
  const featureName =
    featureLineIdx >= 0
      ? lines[featureLineIdx].replace(/^\s*Feature\s*:\s*/i, '').trim()
      : filename.replace(/\.feature$/i, '');

  const featureTags = featureLineIdx >= 0 ? extractTagLines(lines, featureLineIdx) : [];

  // Find all Scenario / Scenario Outline indices
  const scenarioIndices: number[] = [];
  lines.forEach((l, i) => {
    if (/^\s*(Scenario Outline|Scenario)\s*:/i.test(l)) scenarioIndices.push(i);
  });

  const isTagLine = (line: string) => /^\s*@[\w.:-]+/.test(line);

  // Feature header = everything before first Scenario, with tag lines removed
  const firstIdx = scenarioIndices[0] ?? lines.length;
  const featureHeader = lines
    .slice(0, firstIdx)
    .filter((l) => !isTagLine(l))
    .join('\n')
    .trimEnd();

  const scenarios: ParsedScenario[] = scenarioIndices.map((startIdx, i) => {
    const endIdx = scenarioIndices[i + 1] ?? lines.length;
    // Strip tag lines from the scenario block
    const block = lines.slice(startIdx, endIdx).filter((l) => !isTagLine(l));
    const titleMatch = block[0]?.match(/^\s*(?:Scenario Outline|Scenario)\s*:\s*(.+)/i);
    const title = titleMatch ? titleMatch[1].trim() : `Scenario ${i + 1}`;
    const scenarioTags = extractTagLines(lines, startIdx);
    const content = `${featureHeader}\n\n${block.join('\n').trimEnd()}`;
    return { title, content, tags: scenarioTags };
  });

  if (scenarios.length === 0) {
    scenarios.push({ title: featureName, content: rawContent, tags: [] });
  }

  return { featureName, featureTags, scenarios };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-z0-9_\-]/gi, '_');
}

function TestCaseRow({
  tc,
  projectId,
  depth,
  onRefresh,
  onDragStart,
  onDragEnd,
  isDragging,
  isSelected,
  onToggleSelect,
}: {
  tc: TestCase;
  projectId: number;
  depth: number;
  onRefresh: () => void;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  isDragging: boolean;
  isSelected: boolean;
  onToggleSelect: (info: SelectionInfo) => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const openSplitView = useAppStore((s) => s.openSplitView);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await testCasesApi.delete(tc.id);
      onRefresh();
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <>
      <div
        draggable
        onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; onDragStart({ type: 'tc', id: tc.id, parentFolderId: tc.folderId }); }}
        onDragEnd={onDragEnd}
        className={cn(
          'flex items-center gap-3 py-2 rounded-md group cursor-grab',
          isSelected ? 'bg-indigo-50 dark:bg-indigo-950/30' : 'hover:bg-gray-50 dark:hover:bg-gray-800',
          isDragging && 'opacity-40',
        )}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
      >
        {/* Checkbox */}
        <button
          type="button"
          title={isSelected ? 'Deselect' : 'Select'}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleSelect({ type: 'tc', id: tc.id, parentFolderId: tc.folderId }); }}
          className={cn(
            'shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors',
            isSelected
              ? 'border-indigo-500 bg-indigo-500'
              : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 opacity-0 group-hover:opacity-100',
          )}
          data-testid={`tc-checkbox-${tc.id}`}
          aria-label={isSelected ? 'Deselect test case' : 'Select test case'}
        >
          {isSelected && (
            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        <Link
          href={`/projects/${projectId}/test-cases/${tc.id}`}
          className="flex items-center gap-3 flex-1 min-w-0"
        >
          <svg
            className="w-4 h-4 shrink-0 text-gray-300 dark:text-gray-600 group-hover:text-gray-400 dark:group-hover:text-gray-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          <span className="font-mono text-xs text-gray-400 dark:text-gray-600 shrink-0">
            {tc.refId ?? `TC-${tc.id}`}
          </span>
          <span className="flex-1 text-sm text-gray-700 dark:text-gray-300 truncate group-hover:text-gray-900 dark:group-hover:text-gray-100">
            {tc.title}
          </span>
        </Link>

        <div className="flex items-center gap-2 shrink-0 pr-1">
          {tc.tags?.map((tag) => (
            <Badge key={tag.id} label={tag.name} color={tag.color} />
          ))}
          <Badge label={tc.priority} color={PRIORITY_COLORS[tc.priority]} />
          <Badge label={tc.status} color={STATUS_COLORS[tc.status]} />
          <span className="text-xs text-gray-400 w-20 text-right">
            {new Date(tc.updatedAt).toLocaleDateString()}
          </span>

          {/* Split view button on hover */}
          <button
            title="Open in split view"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSplitView(tc.id); }}
            className="hidden group-hover:flex items-center p-1 text-gray-400 hover:text-indigo-500 rounded ml-1"
            data-testid={`tc-split-${tc.id}`}
            aria-label="Open in split view"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 3H5a2 2 0 00-2 2v14a2 2 0 002 2h4M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M9 3v18M15 3v18" />
            </svg>
          </button>

          {/* Delete button on hover */}
          <button
            title="Delete test case"
            onClick={() => setConfirmOpen(true)}
            className="hidden group-hover:flex items-center p-1 text-gray-400 hover:text-red-500 rounded ml-1"
            data-testid={`tc-delete-${tc.id}`}
            aria-label="Delete test case"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
            </svg>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete test case?"
        description={`"${tc.title}" will be permanently deleted.`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}

function FolderNode({
  folder,
  tcMap,
  projectId,
  depth,
  selectedFolderId,
  onSelectFolder,
  onRefresh,
  dragState,
  dropTarget,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  selectedItems,
  onToggleSelect,
  onImportComplete,
}: {
  folder: Folder;
  tcMap: Map<number, TestCase[]>;
  projectId: number;
  depth: number;
  selectedFolderId: number | null;
  onSelectFolder: (id: number | null) => void;
  onRefresh: () => void;
  dragState: DragState | null;
  dropTarget: number | null;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
  selectedItems: Map<string, SelectionInfo>;
  onToggleSelect: (info: SelectionInfo) => void;
  onImportComplete: (summary: ImportSummary) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [creatingChild, setCreatingChild] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tests = tcMap.get(folder.id) || [];
  const hasChildren = (folder.children?.length ?? 0) > 0 || tests.length > 0;
  const isSelected = selectedFolderId === folder.id;
  const isFiltering = selectedFolderId !== null;
  const visibleTests = isFiltering ? (isSelected ? tests : []) : tests;
  const isDropTarget = dropTarget === folder.id;
  const isDraggingThis = dragState?.items.some(i => i.type === 'folder' && i.id === folder.id) ?? false;
  const isFolderSelected = selectedItems.has(`folder-${folder.id}`);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setImporting(true);
    setImportError('');
    try {
      let importedCount = 0;
      let targetFolderId: number | null = null;

      // Fetch project tags once; used as a mutable cache for find-or-create
      const tagCache: Tag[] = (await tagsApi.listByProject(folder.projectId)).data;

      for (const file of files) {
        const rawContent = await file.text();
        const { featureName, featureTags, scenarios } = parseFeatureFile(rawContent, file.name);

        // Resolve feature-level tags (inherited by all scenarios)
        const featureTagObjs = await Promise.all(
          featureTags.map((name) => resolveTag(name, folder.projectId, tagCache)),
        );
        const featureTagIds = featureTagObjs.map((t) => t.id);

        // Create a subfolder named after the Feature
        const folderRes = await foldersApi.create(folder.projectId, {
          name: featureName,
          parentId: folder.id,
        });
        const newFolderId = folderRes.data.id;
        if (targetFolderId === null) targetFolderId = newFolderId;

        // Create one test case per Scenario
        for (const scenario of scenarios) {
          // Resolve scenario-level tags
          const scenarioTagObjs = await Promise.all(
            scenario.tags.map((name) => resolveTag(name, folder.projectId, tagCache)),
          );
          const scenarioTagIds = scenarioTagObjs.map((t) => t.id);

          // Deduplicate: feature tags + scenario-specific tags
          const tagIds = [...new Set([...featureTagIds, ...scenarioTagIds])];

          await testCasesApi.create(newFolderId, {
            title: scenario.title,
            content: scenario.content,
            tagIds,
          });
          importedCount += 1;
        }
      }
      setExpanded(true);
      if (importedCount > 0) {
        onImportComplete({
          importedCount,
          targetFolderId: targetFolderId ?? folder.id,
        });
      }
    } catch (err: any) {
      setImportError(err.message || 'Import failed');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportFolder = async () => {
    setExporting(true);
    try {
      const res = await testCasesApi.listByFolder(folder.id, { limit: 1000 });
      const testCases = res.data;
      if (testCases.length === 0) return;

      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      for (const tc of testCases) {
        const filename = `${sanitizeFilename(tc.title)}.feature`;
        zip.file(filename, injectTagsIntoContent(tc.content || '', tc.tags ?? []));
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `${sanitizeFilename(folder.name)}.zip`);
    } catch (err: any) {
      console.error('Export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteFolder = async () => {
    setDeleting(true);
    try {
      await foldersApi.delete(folder.projectId, folder.id);
      onRefresh();
    } finally {
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  };

  return (
    <div>
      {/* Folder row */}
      <div
        draggable
        onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; onDragStart({ type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null }); }}
        onDragEnd={onDragEnd}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; onDragOver(folder.id); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) onDragOver(-1); }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDrop(folder.id); }}
        className={cn(
          'flex items-center gap-2 py-1.5 rounded-md cursor-grab group select-none',
          isDropTarget
            ? 'bg-indigo-100 dark:bg-indigo-900/40 ring-1 ring-indigo-400 dark:ring-indigo-600'
            : isFolderSelected
            ? 'bg-indigo-50 dark:bg-indigo-950/30'
            : isSelected
            ? 'bg-indigo-50 dark:bg-indigo-950/40'
            : 'hover:bg-gray-50 dark:hover:bg-gray-800',
          isDraggingThis && 'opacity-40',
        )}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
        onClick={() => {
          setExpanded((v) => !v);
          onSelectFolder(isSelected ? null : folder.id);
        }}
      >
        {/* Checkbox */}
        <button
          type="button"
          title={isFolderSelected ? 'Deselect' : 'Select'}
          onClick={(e) => { e.stopPropagation(); onToggleSelect({ type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null }); }}
          className={cn(
            'shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors',
            isFolderSelected
              ? 'border-indigo-500 bg-indigo-500'
              : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 opacity-0 group-hover:opacity-100',
          )}
        >
          {isFolderSelected && (
            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        {/* Chevron */}
        <span className="w-4 h-4 flex items-center justify-center shrink-0 text-gray-400 dark:text-gray-600">
          {hasChildren ? (
            <svg
              className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          ) : null}
        </span>

        {/* Folder icon */}
        <svg
          className={cn('w-4 h-4 shrink-0', isSelected ? 'text-indigo-400' : 'text-amber-400')}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
        </svg>

        <Link
          href={`/projects/${projectId}/folders/${folder.id}`}
          onClick={(e) => e.stopPropagation()}
          className={cn('flex-1 text-sm font-medium hover:underline underline-offset-2', isSelected ? 'text-indigo-700 dark:text-indigo-400' : 'text-gray-800 dark:text-gray-200')}
        >
          {folder.name}
        </Link>

        {/* Status indicators */}
        {importing && <span className="text-xs text-indigo-500 opacity-100">Importing...</span>}
        {exporting && <span className="text-xs text-indigo-500 opacity-100">Exporting...</span>}

        {/* Test count on hover */}
        {!importing && !exporting && (
          <span className="text-xs text-gray-400 dark:text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity">
            {tests.length} {tests.length === 1 ? 'test' : 'tests'}
          </span>
        )}

        {/* Action buttons */}
        <div className="hidden group-hover:flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
          {/* Import .feature files */}
          <button
            title="Import .feature files"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="flex items-center p-1 text-gray-400 hover:text-indigo-500 rounded disabled:opacity-40"
            data-testid={`folder-import-${folder.id}`}
            aria-label="Import .feature files"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
          </button>

          {/* Export folder as .zip */}
          <button
            title="Export folder as .zip"
            onClick={handleExportFolder}
            disabled={exporting || tests.length === 0}
            className="flex items-center p-1 text-gray-400 hover:text-indigo-500 rounded disabled:opacity-40"
            data-testid={`folder-export-${folder.id}`}
            aria-label="Export folder as .zip"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>

          {/* New subfolder */}
          <button
            title="New subfolder"
            onClick={() => { setCreatingChild(true); setExpanded(true); }}
            className="flex items-center p-1 text-gray-400 hover:text-indigo-500 rounded"
            data-testid={`folder-new-subfolder-${folder.id}`}
            aria-label="New subfolder"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h4a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
            </svg>
          </button>

          {/* New test case */}
          <Link
            href={`/projects/${projectId}/test-cases/new?folderId=${folder.id}`}
            title="New test case in this folder"
            className="flex items-center p-1 text-gray-400 hover:text-indigo-500 rounded"
            data-testid={`folder-new-tc-${folder.id}`}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </Link>

          {/* Delete folder */}
          <button
            title="Delete folder"
            onClick={() => setConfirmDeleteOpen(true)}
            className="flex items-center p-1 text-gray-400 hover:text-red-500 rounded"
            data-testid={`folder-delete-${folder.id}`}
            aria-label="Delete folder"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
            </svg>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete folder?"
        description={`"${folder.name}" and all its contents will be permanently deleted.`}
        loading={deleting}
        onConfirm={handleDeleteFolder}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".feature"
        multiple
        className="hidden"
        onChange={handleImport}
      />

      {/* Import error */}
      {importError && (
        <div
          className="text-xs text-red-500 py-1"
          style={{ paddingLeft: `${depth * 20 + 36}px` }}
        >
          {importError}
        </div>
      )}

      {/* Expanded content */}
      {expanded && (
        <div>
          {/* Inline subfolder creation form */}
          {creatingChild && (
            <div style={{ paddingLeft: `${(depth + 1) * 20 + 8}px` }} className="py-2 pr-3">
              <FolderForm
                projectId={projectId}
                parentId={folder.id}
                onSuccess={() => { onRefresh(); setCreatingChild(false); }}
                onCancel={() => setCreatingChild(false)}
              />
            </div>
          )}

          {/* Child folders */}
          {folder.children?.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              tcMap={tcMap}
              projectId={projectId}
              depth={depth + 1}
              selectedFolderId={selectedFolderId}
              onSelectFolder={onSelectFolder}
              onRefresh={onRefresh}
              dragState={dragState}
              dropTarget={dropTarget}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              selectedItems={selectedItems}
              onToggleSelect={onToggleSelect}
              onImportComplete={onImportComplete}
            />
          ))}

          {/* Test cases */}
          {visibleTests.map((tc) => (
            <TestCaseRow
              key={tc.id}
              tc={tc}
              projectId={projectId}
              depth={depth}
              onRefresh={onRefresh}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              isDragging={dragState?.items.some(i => i.type === 'tc' && i.id === tc.id) ?? false}
              isSelected={selectedItems.has(`tc-${tc.id}`)}
              onToggleSelect={onToggleSelect}
            />
          ))}

          {/* Empty state */}
          {!hasChildren && !creatingChild && (
            <div
              className="text-xs text-gray-400 dark:text-gray-600 py-2 italic"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              Empty folder
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface ProjectTreeProps {
  folders: Folder[];
  testCases: TestCase[];
  projectId: number;
  onRefresh: () => void;
}

export default function ProjectTree({ folders, testCases, projectId, onRefresh }: ProjectTreeProps) {
  const router = useRouter();
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [creatingRoot, setCreatingRoot] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<Map<string, SelectionInfo>>(new Map());
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [movingSaving, setMovingSaving] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);

  const tcMap = new Map<number, TestCase[]>();
  for (const tc of testCases) {
    if (tc.folderId == null) continue;
    if (!tcMap.has(tc.folderId)) tcMap.set(tc.folderId, []);
    tcMap.get(tc.folderId)!.push(tc);
  }

  const selectedFolder = selectedFolderId ? findFolder(folders, selectedFolderId) : null;
  const selectedTests = selectedFolderId ? (tcMap.get(selectedFolderId) ?? []) : [];

  const handleToggleSelect = useCallback((info: SelectionInfo) => {
    const key = `${info.type}-${info.id}`;
    setSelectedItems(prev => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, info);
      return next;
    });
  }, []);

  const handleDragStart = useCallback((info: SelectionInfo) => {
    const key = `${info.type}-${info.id}`;
    setSelectedItems(prev => {
      if (prev.has(key)) {
        setDragState({ items: [...prev.values()] });
      } else {
        setDragState({ items: [info] });
      }
      return prev;
    });
  }, []);

  const handleDragEnd = useCallback(() => { setDragState(null); setDropTarget(null); }, []);
  const handleDragOver = useCallback((folderId: number) => setDropTarget(folderId === -1 ? null : folderId), []);

  const moveItems = useCallback(async (items: SelectionInfo[], targetFolderId: number) => {
    for (const item of items) {
      if (item.type === 'tc') {
        if (item.parentFolderId === targetFolderId) continue;
        await testCasesApi.update(item.id, { folderId: targetFolderId });
      } else {
        if (item.id === targetFolderId) continue;
        if (item.parentFolderId === targetFolderId) continue;
        if (isDescendant(folders, item.id, targetFolderId)) continue;
        await foldersApi.update(projectId, item.id, { parentId: targetFolderId });
      }
    }
  }, [folders, projectId]);

  const handleDrop = useCallback(async (targetFolderId: number) => {
    if (!dragState) return;
    setDragState(null);
    setDropTarget(null);
    await moveItems(dragState.items, targetFolderId);
    setSelectedItems(new Map());
    onRefresh();
  }, [dragState, moveItems, onRefresh]);

  const handleMultiMove = useCallback(async (targetFolderId: number) => {
    setMovingSaving(true);
    try {
      await moveItems([...selectedItems.values()], targetFolderId);
      setSelectedItems(new Map());
      setMovePickerOpen(false);
      onRefresh();
    } finally {
      setMovingSaving(false);
    }
  }, [selectedItems, moveItems, onRefresh]);

  return (
    <div className="flex flex-col">
      {/* Tree header */}
      <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-gray-100 dark:border-gray-800">
        {selectedFolder ? (
          <div className="flex items-center gap-2 text-sm">
            <button
              onClick={() => setSelectedFolderId(null)}
              className="flex items-center gap-1 font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
            >
              <ChevronLeft className="size-3.5" />
              All
            </button>
            <span className="text-gray-300 dark:text-gray-600">/</span>
            <span className="text-gray-700 dark:text-gray-300 font-medium">{selectedFolder.name}</span>
            <span className="text-gray-400 dark:text-gray-500 text-xs">
              ({selectedTests.length} test{selectedTests.length !== 1 ? 's' : ''})
            </span>
          </div>
        ) : (
          <span className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Folders</span>
        )}

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setCreatingRoot(true)}
            variant="subtle"
            size="xs"
            className="text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
          >
            <FolderPlus className="size-3.5" />
            New Folder
          </Button>
          <Button
            onClick={() => setGenerateOpen(true)}
            variant="subtle"
            size="xs"
            className="text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
          >
            <Sparkles className="size-3.5" />
            Generate
          </Button>
        </div>
      </div>

      {/* Root folder creation form */}
      {creatingRoot && (
        <div className="px-2 py-2 mb-1 border-b border-gray-100 dark:border-gray-800">
          <FolderForm
            projectId={projectId}
            onSuccess={() => { onRefresh(); setCreatingRoot(false); }}
            onCancel={() => setCreatingRoot(false)}
          />
        </div>
      )}

      {/* Empty state */}
      {folders.length === 0 && !creatingRoot && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <svg
            className="w-10 h-10 mb-3 text-gray-200 dark:text-gray-700"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"
            />
          </svg>
          <p className="text-sm text-gray-500 dark:text-gray-400">No folders yet</p>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Click "New Folder" above to get started</p>
        </div>
      )}

      {/* Folder tree */}
      {folders.map((folder) => (
        <FolderNode
          key={folder.id}
          folder={folder}
          tcMap={tcMap}
          projectId={projectId}
          depth={0}
          selectedFolderId={selectedFolderId}
          onSelectFolder={setSelectedFolderId}
          onRefresh={onRefresh}
          dragState={dragState}
          dropTarget={dropTarget}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          selectedItems={selectedItems}
          onToggleSelect={handleToggleSelect}
          onImportComplete={setImportSummary}
        />
      ))}

      {/* Selection bar */}
      {selectedItems.size > 0 && (
        <div className="sticky bottom-0 flex items-center gap-3 px-3 py-2 bg-indigo-50 dark:bg-indigo-950/70 border-t border-indigo-200 dark:border-indigo-800 rounded-b-lg mt-1">
          <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300 flex-1">
            {selectedItems.size} item{selectedItems.size !== 1 ? 's' : ''} selected
          </span>
          <button
            type="button"
            onClick={() => setMovePickerOpen(true)}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
            Move to…
          </button>
          <button
            type="button"
            onClick={() => setSelectedItems(new Map())}
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300"
          >
            Clear
          </button>
        </div>
      )}

      <Modal
        open={movePickerOpen}
        onClose={() => setMovePickerOpen(false)}
        title={`Move ${selectedItems.size} item${selectedItems.size !== 1 ? 's' : ''} to…`}
      >
        {movePickerOpen && (
          <FolderPicker
            projectId={projectId}
            saving={movingSaving}
            onConfirm={handleMultiMove}
            onCancel={() => setMovePickerOpen(false)}
          />
        )}
      </Modal>

      <GenerateFromJiraModal
        open={generateOpen}
        onClose={() => { setGenerateOpen(false); onRefresh(); }}
        projectId={projectId}
      />

      <Modal
        open={importSummary !== null}
        onClose={() => {
          setImportSummary(null);
          onRefresh();
        }}
        title="Import complete"
        size="sm"
      >
        {importSummary && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              <strong>{importSummary.importedCount}</strong> test case
              {importSummary.importedCount !== 1 ? 's' : ''} imported successfully.
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setImportSummary(null);
                  onRefresh();
                }}
              >
                Close
              </Button>
              <Button
                onClick={() => {
                  const targetFolderId = importSummary.targetFolderId;
                  setImportSummary(null);
                  router.push(`/projects/${projectId}/folders/${targetFolderId}`);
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

function flattenForPicker(folders: Folder[], depth: number): { folder: Folder; depth: number }[] {
  return folders.flatMap(f => [{ folder: f, depth }, ...flattenForPicker(f.children ?? [], depth + 1)]);
}

function FolderPicker({
  projectId,
  saving,
  onConfirm,
  onCancel,
}: {
  projectId: number;
  saving: boolean;
  onConfirm: (folderId: number) => void;
  onCancel: () => void;
}) {
  const [flatFolders, setFlatFolders] = useState<{ folder: Folder; depth: number }[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    foldersApi.getTree(projectId).then(res => {
      setFlatFolders(flattenForPicker(res.data, 0));
      setLoading(false);
    });
  }, [projectId]);

  return (
    <div className="flex flex-col gap-4">
      {loading ? (
        <div className="py-8 text-center text-sm text-gray-400">Loading folders…</div>
      ) : (
        <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
          {flatFolders.length === 0 && (
            <div className="py-6 text-center text-sm text-gray-400">No folders available.</div>
          )}
          {flatFolders.map(({ folder, depth }) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelected(folder.id)}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors',
                selected === folder.id
                  ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400'
                  : 'hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300',
              )}
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <svg
                className={cn('w-4 h-4 shrink-0', selected === folder.id ? 'text-indigo-400' : 'text-amber-400')}
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
              </svg>
              <span className="truncate">{folder.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 text-sm rounded-md border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => selected !== null && onConfirm(selected)}
          disabled={selected === null || saving}
          className="px-3 py-1.5 text-sm rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? 'Moving…' : 'Move here'}
        </button>
      </div>
    </div>
  );
}

function findFolder(folders: Folder[], id: number): Folder | null {
  for (const f of folders) {
    if (f.id === id) return f;
    const found = findFolder(f.children ?? [], id);
    if (found) return found;
  }
  return null;
}

function isDescendant(folders: Folder[], ancestorId: number, targetId: number): boolean {
  const ancestor = findFolder(folders, ancestorId);
  if (!ancestor) return false;
  return _hasDescendant(ancestor, targetId);
}

function _hasDescendant(folder: Folder, targetId: number): boolean {
  for (const child of folder.children ?? []) {
    if (child.id === targetId) return true;
    if (_hasDescendant(child, targetId)) return true;
  }
  return false;
}
