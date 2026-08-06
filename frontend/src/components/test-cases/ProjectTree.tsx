'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import type { Folder, TestCase } from '@/types';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import BulkActionBar from '@/components/test-cases/BulkActionBar';
import FolderPicker from '@/components/folders/FolderPicker';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import type { Tag } from '@/types';
import { useAppStore } from '@/store';
import { useFolderTestCases } from './hooks/useFolderTestCases';
import { useTestCaseSearch } from './hooks/useTestCaseSearch';

interface SelectionInfo {
  type: 'folder' | 'tc';
  id: number;
  parentFolderId: number | null;
}

interface DragState {
  items: SelectionInfo[];
}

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
  depth,
  onMutated,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  isDragging,
  isSelected,
  onToggleSelect,
}: {
  tc: TestCase;
  depth: number;
  onMutated: (folderIds: number[]) => void;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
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
      onMutated(tc.folderId != null ? [tc.folderId] : []);
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <>
      <div
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.effectAllowed = 'move';
          // Required by the HTML spec: a drag whose data store stays empty is aborted by
          // Safari and Firefox. Chrome tolerates it, which is why this went unnoticed.
          e.dataTransfer.setData('text/plain', `tc-${tc.id}`);
          onDragStart({ type: 'tc', id: tc.id, parentFolderId: tc.folderId });
        }}
        onDragEnd={onDragEnd}
        // Dropping onto a test case means "into the folder that holds it", so the whole
        // contents area of a folder is a valid target rather than just its 28px header row.
        onDragOver={tc.folderId != null ? (e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; onDragOver(tc.folderId!); } : undefined}
        onDrop={tc.folderId != null ? (e) => { e.preventDefault(); e.stopPropagation(); onDrop(tc.folderId!); } : undefined}
        onClick={() => onToggleSelect({ type: 'tc', id: tc.id, parentFolderId: tc.folderId })}
        className={cn(
           'flex items-center gap-3 py-2 rounded-md group cursor-pointer active:cursor-grabbing',
           isSelected ? 'bg-[var(--accent)]/10' : 'hover:bg-[var(--surface-300)]',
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
               ? 'border-[var(--accent)] bg-[var(--accent)]'
              : 'border-[var(--border-medium)] bg-[var(--surface-100)] opacity-0 group-hover:opacity-100',
          )}
        >
          {isSelected && (
            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        <div className="flex items-center gap-3 flex-1 min-w-0">
          <svg
            className="w-4 h-4 shrink-0 text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]"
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
          <span className="font-mono text-xs text-[var(--muted-foreground)] shrink-0">
            {tc.refId ?? `TC-${tc.id}`}
          </span>
          <span className="flex-1 text-sm text-[var(--foreground)] truncate group-hover:text-[var(--accent)]">
            {tc.title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 pr-1">
          {tc.tags?.map((tag) => (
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

          {/* Split view button — the only way to open a test case from the tree */}
          <button
            title="Open in split view"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSplitView(tc.id); }}
            className="flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded ml-1"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 3H5a2 2 0 00-2 2v14a2 2 0 002 2h4M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M9 3v18M15 3v18" />
            </svg>
          </button>

          {/* Delete button on hover */}
          <button
            title="Delete test case"
            onClick={(e) => { e.stopPropagation(); setConfirmOpen(true); }}
            className="hidden group-hover:flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--destructive)] rounded ml-1"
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
  counts,
  loadingFolderIds,
  failedFolderIds,
  loadFolder,
  depth,
  onRefresh,
  onMutated,
  dragState,
  dropTarget,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  selectedItems,
  onToggleSelect,
  onImportComplete,
  isSearching,
}: {
  folder: Folder;
  tcMap: Map<number, TestCase[]>;
  counts: Record<number, number>;
  loadingFolderIds: Set<number>;
  failedFolderIds: Set<number>;
  loadFolder: (folderId: number) => void;
  depth: number;
  onRefresh: () => void;
  onMutated: (folderIds: number[]) => void;
  dragState: DragState | null;
  dropTarget: number | null;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
  selectedItems: Map<string, SelectionInfo>;
  onToggleSelect: (info: SelectionInfo) => void;
  onImportComplete: (summary: ImportSummary) => void;
  isSearching: boolean;
}) {
  const [expanded, setExpanded] = useState(depth === 0);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importPickerOpen, setImportPickerOpen] = useState(false);
  const [dragOverImport, setDragOverImport] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLoading = loadingFolderIds.has(folder.id);
  const hasFailed = failedFolderIds.has(folder.id);

  useEffect(() => {
    if (expanded && !tcMap.has(folder.id) && !isLoading && !hasFailed && !isSearching) {
      loadFolder(folder.id);
    }
  }, [expanded, folder.id, tcMap, isLoading, hasFailed, isSearching, loadFolder]);

  const tests = tcMap.get(folder.id) || [];
  const folderTestCount = isSearching ? tests.length : (counts[folder.id] ?? 0);
  const hasChildren = (folder.children?.length ?? 0) > 0 || folderTestCount > 0;
  const visibleTests = tests;
  const isDropTarget = dropTarget === folder.id;
  const isDraggingThis = dragState?.items.some(i => i.type === 'folder' && i.id === folder.id) ?? false;
  const isFolderSelected = selectedItems.has(`folder-${folder.id}`);

  const importFeatureFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const invalidFile = files.find((file) => !file.name.toLowerCase().endsWith('.feature'));
    if (invalidFile) {
      setImportError('Only .feature files are supported.');
      return;
    }

    setImporting(true);
    setImportPickerOpen(false);
    setDragOverImport(false);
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

  if (isSearching && !folderHasVisibleContent(folder, tcMap)) return null;

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    await importFeatureFiles(files);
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
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.effectAllowed = 'move';
          // See TestCaseRow: an empty drag data store aborts the drag outside Chrome.
          e.dataTransfer.setData('text/plain', `folder-${folder.id}`);
          onDragStart({ type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null });
        }}
        onDragEnd={onDragEnd}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; onDragOver(folder.id); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) onDragOver(-1); }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDrop(folder.id); }}
        className={cn(
           'flex items-center gap-2 py-1.5 rounded-md cursor-pointer active:cursor-grabbing group select-none',
           isDropTarget
             ? 'bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]'
             : isFolderSelected
             ? 'bg-[var(--accent)]/10'
             : 'hover:bg-[var(--surface-300)]',
           isDraggingThis && 'opacity-40',
         )}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
        onClick={() => onToggleSelect({ type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null })}
      >
        {/* Checkbox */}
        <button
          type="button"
          title={isFolderSelected ? 'Deselect' : 'Select'}
          onClick={(e) => { e.stopPropagation(); onToggleSelect({ type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null }); }}
          className={cn(
            'shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors',
            isFolderSelected
               ? 'border-[var(--accent)] bg-[var(--accent)]'
              : 'border-[var(--border-medium)] bg-[var(--surface-100)] opacity-0 group-hover:opacity-100',
          )}
        >
          {isFolderSelected && (
            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        {/* Chevron — the only expand/collapse control */}
        <button
          type="button"
          title={expanded ? 'Collapse' : 'Expand'}
          onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
          className={cn(
            'w-4 h-4 flex items-center justify-center shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            !hasChildren && 'invisible pointer-events-none',
          )}
        >
          <svg
            className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Folder icon */}
        <svg
          className="w-4 h-4 shrink-0 text-[var(--gold)]"
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
        </svg>

        <span className="flex-1 text-sm font-medium text-[var(--foreground)]">
          {folder.name}
        </span>

        {/* Status indicators */}
          {importing && <span className="text-xs text-[var(--accent)] opacity-100">Importing...</span>}
          {exporting && <span className="text-xs text-[var(--accent)] opacity-100">Exporting...</span>}

        {/* Test count on hover */}
        {!importing && !exporting && (
          <span className="text-xs text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 transition-opacity">
            {folderTestCount} {folderTestCount === 1 ? 'test' : 'tests'}
          </span>
        )}

        {/* Action buttons */}
        <div className="hidden group-hover:flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
          {/* Import .feature files */}
          <button
            title="Import .feature files"
            onClick={() => {
              setImportError('');
              setImportPickerOpen(true);
            }}
            disabled={importing}
            className="flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded disabled:opacity-40"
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
            className="flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded disabled:opacity-40"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>

          {/* Delete folder */}
          <button
            title="Delete folder"
            onClick={() => setConfirmDeleteOpen(true)}
            className="flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--destructive)] rounded"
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

      <Modal
        open={importPickerOpen}
        onClose={() => {
          if (importing) return;
          setImportPickerOpen(false);
          setDragOverImport(false);
        }}
        title="Import .feature files"
        size="md"
      >
        <div className="flex flex-col gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverImport(true);
            }}
            onDragLeave={() => setDragOverImport(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverImport(false);
              const files = Array.from(e.dataTransfer.files ?? []);
              if (files.length > 0) {
                void importFeatureFiles(files);
              }
            }}
            className={cn(
              'rounded-[var(--rounded-md)] border-2 border-dashed p-6 text-center transition-colors',
              dragOverImport
                ? 'border-[var(--ring)] bg-[var(--surface-300)]'
                : 'border-[var(--hairline)] bg-[var(--canvas-soft)]',
            )}
          >
            <p className="text-sm text-[var(--foreground)]">Drop .feature files here</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">or use Browse to pick one or more files</p>
            <div className="mt-4">
              <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={importing}>
                Browse
              </Button>
            </div>
          </div>
          {importing && <p className="text-sm text-[var(--muted-foreground)]">Importing files...</p>}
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

      {/* Import error */}
      {importError && (
        <div
          className="text-xs text-[var(--destructive)] py-1"
          style={{ paddingLeft: `${depth * 20 + 36}px` }}
        >
          {importError}
        </div>
      )}

      {/* Expanded content */}
      {(expanded || isSearching) && (
        <div>
          {/* Child folders */}
          {folder.children?.map((child) => (
            <FolderNode
              key={child.id}
              folder={child}
              tcMap={tcMap}
              counts={counts}
              loadingFolderIds={loadingFolderIds}
              failedFolderIds={failedFolderIds}
              loadFolder={loadFolder}
              depth={depth + 1}
              onRefresh={onRefresh}
              onMutated={onMutated}
              dragState={dragState}
              dropTarget={dropTarget}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              selectedItems={selectedItems}
              onToggleSelect={onToggleSelect}
              onImportComplete={onImportComplete}
              isSearching={isSearching}
            />
          ))}

          {/* Lazy-load status for this folder's test cases */}
          {!isSearching && isLoading && (
            <div
              className="flex items-center gap-2 py-2 text-xs text-[var(--muted-foreground)]"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              <Spinner className="w-3 h-3" />
              Loading test cases…
            </div>
          )}

          {!isSearching && hasFailed && (
            <div
              className="flex items-center gap-2 py-2 text-xs text-[var(--destructive)]"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              Failed to load test cases.
              <button type="button" className="underline" onClick={() => loadFolder(folder.id)}>
                Retry
              </button>
            </div>
          )}

          {/* Test cases */}
          {visibleTests.map((tc) => (
            <TestCaseRow
              key={tc.id}
              tc={tc}
              depth={depth}
              onMutated={onMutated}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              isDragging={dragState?.items.some(i => i.type === 'tc' && i.id === tc.id) ?? false}
              isSelected={selectedItems.has(`tc-${tc.id}`)}
              onToggleSelect={onToggleSelect}
            />
          ))}

          {/* Empty state */}
          {!hasChildren && (
            <div
              className="text-xs text-[var(--muted-foreground)] py-2 italic"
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
  counts: Record<number, number>;
  projectId: number;
  onRefresh: () => void;
  onCountsChanged?: (counts: Record<number, number>) => void;
}

export default function ProjectTree({ folders, counts: initialCounts, projectId, onRefresh, onCountsChanged }: ProjectTreeProps) {
  const router = useRouter();
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<Map<string, SelectionInfo>>(new Map());
  // Mirrors selectedItems so dragstart can read the current selection without an impure state updater.
  const selectedItemsRef = useRef(selectedItems);
  selectedItemsRef.current = selectedItems;
  const [moveError, setMoveError] = useState('');
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [movingSaving, setMovingSaving] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const { counts, loadedTests, loadingFolderIds, failedFolderIds, loadFolder, refreshLoadedFolders } =
    useFolderTestCases(projectId, initialCounts);
  const { searchQuery, setSearchQuery, searchResults, searchLoading, searchTruncated } =
    useTestCaseSearch(projectId);
  const isSearching = searchQuery.trim().length > 0;

  useEffect(() => {
    onCountsChanged?.(counts);
  }, [counts, onCountsChanged]);

  const tcMap = useMemo(() => {
    if (isSearching && searchResults) {
      const map = new Map<number, TestCase[]>();
      for (const tc of searchResults) {
        if (tc.folderId == null) continue;
        if (!map.has(tc.folderId)) map.set(tc.folderId, []);
        map.get(tc.folderId)!.push(tc);
      }
      return map;
    }
    return loadedTests;
  }, [isSearching, searchResults, loadedTests]);

  const handleToggleSelect = useCallback((info: SelectionInfo) => {
    const key = `${info.type}-${info.id}`;
    setSelectedItems(prev => {
      const next = new Map(prev);

      if (info.type !== 'folder') {
        if (next.has(key)) next.delete(key);
        else next.set(key, info);
        return next;
      }

      const selectedFolder = findFolder(folders, info.id);
      if (!selectedFolder) {
        if (next.has(key)) next.delete(key);
        else next.set(key, info);
        return next;
      }

      const branchItems = collectFolderBranchSelections(selectedFolder, tcMap);
      const shouldDeselect = next.has(key);

      if (shouldDeselect) {
        for (const item of branchItems) {
          next.delete(`${item.type}-${item.id}`);
        }
      } else {
        for (const item of branchItems) {
          next.set(`${item.type}-${item.id}`, item);
        }
      }

      return next;
    });
  }, [folders, tcMap]);

  const handleDragStart = useCallback((info: SelectionInfo) => {
    const key = `${info.type}-${info.id}`;
    const selected = selectedItemsRef.current;
    // Dragging something that is already selected drags the whole selection; otherwise just it.
    setDragState({ items: selected.has(key) ? [...selected.values()] : [info] });
  }, []);

  const handleDragEnd = useCallback(() => { setDragState(null); setDropTarget(null); }, []);
  const handleDragOver = useCallback((folderId: number) => setDropTarget(folderId === -1 ? null : folderId), []);

  const moveItems = useCallback(async (items: SelectionInfo[], targetFolderId: number) => {
    // A folder brings its contents along, so only the top of each selected branch is moved.
    // Without this, every descendant is reparented onto the target and the branch is flattened.
    for (const item of collectTopLevelItems(items, folders)) {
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
    const items = dragState.items;
    setDragState(null);
    setDropTarget(null);
    setMoveError('');
    try {
      await moveItems(items, targetFolderId);
    } catch (err: any) {
      // Without this the tree just silently stays put, which is indistinguishable from a no-op drop.
      setMoveError(err?.message || 'Could not move the dragged items.');
      return;
    }
    setSelectedItems(new Map());
    const hasFolderMove = items.some((i) => i.type === 'folder');
    const tcSourceFolderIds = items
      .filter((i) => i.type === 'tc')
      .map((i) => i.parentFolderId)
      .filter((id): id is number => id != null);
    if (hasFolderMove) {
      onRefresh();
    } else {
      await refreshLoadedFolders([...tcSourceFolderIds, targetFolderId]);
    }
  }, [dragState, moveItems, onRefresh, refreshLoadedFolders]);

  const handleMultiMove = useCallback(async (targetFolderId: number) => {
    setMovingSaving(true);
    try {
      const items = [...selectedItems.values()];
      await moveItems(items, targetFolderId);
      setSelectedItems(new Map());
      setMovePickerOpen(false);
      const hasFolderMove = items.some((i) => i.type === 'folder');
      const tcSourceFolderIds = items
        .filter((i) => i.type === 'tc')
        .map((i) => i.parentFolderId)
        .filter((id): id is number => id != null);
      if (hasFolderMove) {
        onRefresh();
      } else {
        await refreshLoadedFolders([...tcSourceFolderIds, targetFolderId]);
      }
    } finally {
      setMovingSaving(false);
    }
  }, [selectedItems, moveItems, onRefresh, refreshLoadedFolders]);

  const handleBulkDelete = useCallback(async () => {
    setBulkDeleting(true);
    try {
      const deleteItems = collectTopLevelItems([...selectedItems.values()], folders);
      const hasFolderDelete = deleteItems.some((i) => i.type === 'folder');
      const tcFolderIds = deleteItems
        .filter((i) => i.type === 'tc')
        .map((i) => i.parentFolderId)
        .filter((id): id is number => id != null);
      for (const item of deleteItems) {
        if (item.type === 'tc') {
          await testCasesApi.delete(item.id);
        } else {
          await foldersApi.delete(projectId, item.id);
        }
      }
      setSelectedItems(new Map());
      setBulkDeleteConfirmOpen(false);
      if (hasFolderDelete) {
        onRefresh();
      } else {
        await refreshLoadedFolders(tcFolderIds);
      }
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedItems, folders, projectId, onRefresh, refreshLoadedFolders]);

  const handleSelectAll = useCallback(() => {
    const visibleTcs = isSearching
      ? (searchResults ?? [])
      : [...loadedTests.values()].flat();
    setSelectedItems((prev) => {
      const next = new Map(prev);
      for (const tc of visibleTcs) {
        next.set(`tc-${tc.id}`, { type: 'tc', id: tc.id, parentFolderId: tc.folderId });
      }
      return next;
    });
  }, [isSearching, searchResults, loadedTests]);

  const selectedTcItems = [...selectedItems.values()].filter((item) => item.type === 'tc');
  const tcIds = new Set(selectedTcItems.map((item) => item.id));

  return (
    <div className="flex flex-col">
      {/* Tree header */}
      <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-[var(--border)]">
        <span className="text-[var(--caption)] font-semibold text-[var(--ink)]">Folders</span>

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setGenerateOpen(true)}
            variant="subtle"
            size="xs"
            className="text-[var(--accent)] hover:text-[var(--destructive)]"
          >
            <Sparkles className="size-3.5" />
            Generate
          </Button>
        </div>
      </div>

      {/* Search input */}
      <div className="px-2 py-1.5 border-b border-[var(--border)]">
        <div className="relative">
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
        {isSearching && searchLoading && (
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">Searching…</p>
        )}
        {isSearching && !searchLoading && searchTruncated && (
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">Showing first 100 matches — refine your search.</p>
        )}
      </div>

      {/* Empty state */}
      {folders.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <svg
            className="w-10 h-10 mb-3 text-[var(--muted-foreground)]/20"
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
          <p className="text-sm text-[var(--foreground)]">No folders yet</p>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">Use "Add Root Directory" in the sidebar to get started</p>
        </div>
      )}

      {/* Move failure — a silently stale tree is indistinguishable from a rejected drop */}
      {moveError && (
        <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-[var(--destructive)]">
          {moveError}
          <button type="button" className="underline" onClick={() => setMoveError('')}>
            Dismiss
          </button>
        </div>
      )}

      {/* Folder tree */}
      {folders.map((folder) => (
        <FolderNode
          key={folder.id}
          folder={folder}
          tcMap={tcMap}
          counts={counts}
          loadingFolderIds={loadingFolderIds}
          failedFolderIds={failedFolderIds}
          loadFolder={loadFolder}
          depth={0}
          onRefresh={onRefresh}
          onMutated={(folderIds) => { void refreshLoadedFolders(folderIds); }}
          dragState={dragState}
          dropTarget={dropTarget}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          selectedItems={selectedItems}
          onToggleSelect={handleToggleSelect}
          onImportComplete={setImportSummary}
          isSearching={isSearching}
        />
      ))}

      {/* Selection bar */}
      {selectedItems.size > 0 && selectedTcItems.length === 0 && (
        <div className="sticky bottom-0 z-20 flex items-center gap-3 px-3 py-2 bg-[var(--surface-300)]/85 backdrop-blur-sm border-t border-[var(--border-medium)] rounded-b-lg mt-1 shadow-[0_-8px_20px_rgba(0,0,0,0.08)]">
          <span className="text-sm font-medium text-[var(--accent)] flex-1">
            {selectedItems.size} item{selectedItems.size !== 1 ? 's' : ''} selected
          </span>
          <Button
            size="xs"
            variant="default"
            onClick={() => setMovePickerOpen(true)}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
            Move to…
          </Button>
          <Button
            size="xs"
            variant="destructive"
            onClick={() => setBulkDeleteConfirmOpen(true)}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
            </svg>
            Delete
          </Button>
          <button
            type="button"
            onClick={() => setSelectedItems(new Map())}
            className="text-xs text-[var(--accent)] hover:text-[var(--destructive)]"
          >
            Clear
          </button>
        </div>
      )}

      {selectedTcItems.length > 0 && (
        <BulkActionBar
          selectedIds={tcIds}
          onClear={() => setSelectedItems(new Map())}
          onSelectAll={handleSelectAll}
          onRefresh={() => { void refreshLoadedFolders(); }}
          projectId={projectId}
        />
      )}

      <ConfirmDialog
        open={bulkDeleteConfirmOpen}
        title={`Delete ${selectedItems.size} item${selectedItems.size !== 1 ? 's' : ''}?`}
        description="Selected items will be permanently deleted. This action cannot be undone."
        loading={bulkDeleting}
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteConfirmOpen(false)}
      />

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
            <p className="text-sm text-[var(--foreground)]">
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

function folderHasVisibleContent(folder: Folder, tcMap: Map<number, TestCase[]>): boolean {
  const tests = tcMap.get(folder.id) ?? [];
  if (tests.length > 0) return true;
  return (folder.children ?? []).some((child) => folderHasVisibleContent(child, tcMap));
}

function findFolder(folders: Folder[], id: number): Folder | null {
  for (const f of folders) {
    if (f.id === id) return f;
    const found = findFolder(f.children ?? [], id);
    if (found) return found;
  }
  return null;
}

function collectFolderBranchSelections(folder: Folder, tcMap: Map<number, TestCase[]>): SelectionInfo[] {
  const items: SelectionInfo[] = [
    { type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null },
  ];

  const tests = tcMap.get(folder.id) ?? [];
  for (const tc of tests) {
    items.push({ type: 'tc', id: tc.id, parentFolderId: tc.folderId });
  }

  for (const child of folder.children ?? []) {
    items.push(...collectFolderBranchSelections(child, tcMap));
  }

  return items;
}

/**
 * Reduce a cascaded selection to the items that actually need an operation applied.
 *
 * Selecting a folder cascades to its whole branch, but folders carry their contents with them:
 * deleting or moving the branch root already covers every descendant. Acting on the descendants
 * too is at best redundant and at worst destructive — for a move it reparents each child onto the
 * target, flattening the tree.
 */
function collectTopLevelItems(items: SelectionInfo[], folders: Folder[]): SelectionInfo[] {
  const selectedFolderIds = new Set(items.filter((item) => item.type === 'folder').map((item) => item.id));
  const topLevelFolderIds = new Set<number>();

  for (const folderId of selectedFolderIds) {
    if (!folderHasSelectedAncestor(folders, folderId, selectedFolderIds)) {
      topLevelFolderIds.add(folderId);
    }
  }

  const topLevelItems: SelectionInfo[] = [];
  for (const item of items) {
    if (item.type === 'folder') {
      if (topLevelFolderIds.has(item.id)) {
        topLevelItems.push(item);
      }
      continue;
    }

    if (!isFolderCoveredBySelection(folders, item.parentFolderId, topLevelFolderIds)) {
      topLevelItems.push(item);
    }
  }

  return topLevelItems;
}

function folderHasSelectedAncestor(folders: Folder[], folderId: number, selectedFolderIds: Set<number>): boolean {
  let current = findFolder(folders, folderId);
  while (current?.parentId != null) {
    if (selectedFolderIds.has(current.parentId)) {
      return true;
    }
    current = findFolder(folders, current.parentId);
  }
  return false;
}

function isFolderCoveredBySelection(
  folders: Folder[],
  folderId: number | null,
  selectedFolderIds: Set<number>,
): boolean {
  if (folderId == null) return false;

  let current = findFolder(folders, folderId);
  while (current) {
    if (selectedFolderIds.has(current.id)) {
      return true;
    }
    current = current.parentId != null ? findFolder(folders, current.parentId) : null;
  }

  return false;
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
