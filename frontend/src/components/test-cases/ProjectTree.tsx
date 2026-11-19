'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import type { Folder, TestCase } from '@/types';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import BulkActionBar from '@/components/test-cases/BulkActionBar';
import type { DeleteTarget } from '@/components/test-cases/DeleteTestCasesDialog';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import { resolveImportTag } from '@/lib/import-tags';
import type { Tag } from '@/types';
import { useAppStore } from '@/store';
import { useFolderTestCases } from './hooks/useFolderTestCases';
import { useTestCaseFilter } from './hooks/useTestCaseFilter';
import TestCaseFilterPanel from './TestCaseFilterPanel';
import TestCaseSortControl, { DEFAULT_TEST_CASE_SORT } from './TestCaseSortControl';
import type { TestCaseSort } from '@/lib/api/test-cases';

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
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  reorderActive,
  rowDropEdge,
  onRowDragOver,
  onRowDrop,
  isDragging,
  isSelected,
  onToggleSelect,
}: {
  tc: TestCase;
  depth: number;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
  /**
   * The in-flight drag is entirely test cases from this row's own folder, and
   * the view is in Manual sort — so a drop here means "insert at this edge",
   * not "move into this folder".
   */
  reorderActive: boolean;
  /** Which edge of this row the insertion line sits on, when it is the target. */
  rowDropEdge: 'before' | 'after' | null;
  onRowDragOver: (tc: TestCase, edge: 'before' | 'after') => void;
  onRowDrop: (tc: TestCase, edge: 'before' | 'after') => void;
  isDragging: boolean;
  isSelected: boolean;
  onToggleSelect: (info: SelectionInfo) => void;
}) {
  const openSplitView = useAppStore((s) => s.openSplitView);

  const edgeOf = (e: React.DragEvent): 'before' | 'after' => {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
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
        // Dropping onto a test case normally means "into the folder that holds it", so
        // the whole contents area of a folder is a valid target rather than just its
        // 28px header row. A same-folder drag in Manual sort flips it to "insert here".
        onDragOver={tc.folderId != null ? (e) => {
          e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
          if (reorderActive) onRowDragOver(tc, edgeOf(e));
          else onDragOver(tc.folderId!);
        } : undefined}
        onDrop={tc.folderId != null ? (e) => {
          e.preventDefault(); e.stopPropagation();
          if (reorderActive) onRowDrop(tc, edgeOf(e));
          else onDrop(tc.folderId!);
        } : undefined}
        onClick={() => onToggleSelect({ type: 'tc', id: tc.id, parentFolderId: tc.folderId })}
        className={cn(
           'flex items-start gap-3 py-2 rounded-md group cursor-pointer active:cursor-grabbing',
           isSelected ? 'bg-[var(--accent)]/10' : 'hover:bg-[var(--surface-300)]',
           isDragging && 'opacity-40',
           rowDropEdge === 'before' && 'shadow-[inset_0_2px_0_var(--accent)]',
           rowDropEdge === 'after' && 'shadow-[inset_0_-2px_0_var(--accent)]',
         )}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
      >
        {/* Checkbox */}
        <button
          type="button"
          role="checkbox"
          aria-checked={isSelected}
          title={isSelected ? 'Deselect' : 'Select'}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleSelect({ type: 'tc', id: tc.id, parentFolderId: tc.folderId }); }}
          className={cn(
            'shrink-0 w-4 h-4 mt-1 rounded border flex items-center justify-center transition-colors',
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

        <div className="flex flex-col gap-1 flex-1 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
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

            {/* Split view button — the only way to open a test case from the tree */}
            <button
              title="Open in split view"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSplitView(tc.id); }}
              className="flex items-center shrink-0 p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 3H5a2 2 0 00-2 2v14a2 2 0 002 2h4M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M9 3v18M15 3v18" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pl-7">
            {tc.tags?.map((tag) => (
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
        </div>
      </div>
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
  dragState,
  dropTarget,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  reorderSourceFolderId,
  rowDropSlot,
  onRowDragOver,
  onRowDrop,
  selectedItems,
  partialFolderIds,
  onToggleSelect,
  onImportComplete,
  isFiltering,
}: {
  folder: Folder;
  tcMap: Map<number, TestCase[]>;
  counts: Record<number, number>;
  loadingFolderIds: Set<number>;
  failedFolderIds: Set<number>;
  loadFolder: (folderId: number) => void;
  depth: number;
  onRefresh: () => void;
  dragState: DragState | null;
  dropTarget: number | null;
  onDragStart: (info: SelectionInfo) => void;
  onDragEnd: () => void;
  onDragOver: (folderId: number) => void;
  onDrop: (targetFolderId: number) => void;
  /** Folder whose rows the current drag could reorder; null when it can't reorder anything. */
  reorderSourceFolderId: number | null;
  rowDropSlot: { tcId: number; edge: 'before' | 'after' } | null;
  onRowDragOver: (tc: TestCase, edge: 'before' | 'after') => void;
  onRowDrop: (tc: TestCase, edge: 'before' | 'after') => void;
  selectedItems: Map<string, SelectionInfo>;
  partialFolderIds: Set<number>;
  onToggleSelect: (info: SelectionInfo) => void;
  onImportComplete: (summary: ImportSummary) => void;
  isFiltering: boolean;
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
    if (expanded && !tcMap.has(folder.id) && !isLoading && !hasFailed && !isFiltering) {
      loadFolder(folder.id);
    }
  }, [expanded, folder.id, tcMap, isLoading, hasFailed, isFiltering, loadFolder]);

  // Applying a filter reveals every match; clearing it returns the tree to the
  // shape it opens in. In between, the chevron is free to collapse a folder.
  useEffect(() => {
    setExpanded(isFiltering ? true : depth === 0);
  }, [isFiltering, depth]);

  const tests = tcMap.get(folder.id) || [];
  const folderTestCount = isFiltering ? tests.length : (counts[folder.id] ?? 0);
  // What the row reports. While filtering that is the matches in this branch;
  // otherwise everything underneath, matching the sidebar beside it. The chevron
  // still keys off the direct count — a folder with only descendant cases
  // already has children to expand into.
  const displayTestCount = isFiltering
    ? countVisibleTests(folder, tcMap)
    : rollUpDirectCounts(folder, counts);
  const hasChildren = (folder.children?.length ?? 0) > 0 || folderTestCount > 0;
  const visibleTests = tests;
  const isDropTarget = dropTarget === folder.id;
  const isDraggingThis = dragState?.items.some(i => i.type === 'folder' && i.id === folder.id) ?? false;
  const isFolderSelected = selectedItems.has(`folder-${folder.id}`);
  // Holds a selection without being wholly selected — shows a dash, not a tick.
  const isFolderPartial = !isFolderSelected && partialFolderIds.has(folder.id);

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
          featureTags.map((name) => resolveImportTag(name, folder.projectId, tagCache)),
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
            scenario.tags.map((name) => resolveImportTag(name, folder.projectId, tagCache)),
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

  if (isFiltering && !folderHasVisibleContent(folder, tcMap)) return null;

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
        {/* Checkbox — empty, dashed (partial) or ticked (whole branch) */}
        <button
          type="button"
          role="checkbox"
          aria-checked={isFolderSelected ? true : isFolderPartial ? 'mixed' : false}
          title={isFolderSelected ? 'Deselect' : isFolderPartial ? 'Select all in folder' : 'Select'}
          onClick={(e) => { e.stopPropagation(); onToggleSelect({ type: 'folder', id: folder.id, parentFolderId: folder.parentId ?? null }); }}
          className={cn(
            'shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors',
            isFolderSelected || isFolderPartial
               ? 'border-[var(--accent)] bg-[var(--accent)]'
              : 'border-[var(--border-medium)] bg-[var(--surface-100)] opacity-0 group-hover:opacity-100',
          )}
        >
          {isFolderSelected && (
            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
          {isFolderPartial && (
            <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeWidth={3} d="M6 12h12" />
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

        {/* Test count on hover — this folder and everything under it */}
        {!importing && !exporting && (
          <span className="text-xs text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 transition-opacity">
            {displayTestCount} {displayTestCount === 1 ? 'test' : 'tests'}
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

      {/* Expanded content — gated on `expanded` alone. Including isFiltering here
          forced every folder open and left the chevron with nothing to toggle. */}
      {expanded && (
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
              dragState={dragState}
              dropTarget={dropTarget}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              reorderSourceFolderId={reorderSourceFolderId}
              rowDropSlot={rowDropSlot}
              onRowDragOver={onRowDragOver}
              onRowDrop={onRowDrop}
              selectedItems={selectedItems}
              partialFolderIds={partialFolderIds}
              onToggleSelect={onToggleSelect}
              onImportComplete={onImportComplete}
              isFiltering={isFiltering}
            />
          ))}

          {/* Lazy-load status for this folder's test cases */}
          {!isFiltering && isLoading && (
            <div
              className="flex items-center gap-2 py-2 text-xs text-[var(--muted-foreground)]"
              style={{ paddingLeft: `${(depth + 1) * 20 + 28}px` }}
            >
              <Spinner className="w-3 h-3" />
              Loading test cases…
            </div>
          )}

          {!isFiltering && hasFailed && (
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
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
              reorderActive={reorderSourceFolderId !== null && reorderSourceFolderId === tc.folderId}
              rowDropEdge={rowDropSlot?.tcId === tc.id ? rowDropSlot.edge : null}
              onRowDragOver={onRowDragOver}
              onRowDrop={onRowDrop}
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
  /**
   * The selected test cases as full objects, for page-level actions (export).
   * The tree stays the owner of the selection; the page only mirrors it.
   */
  onSelectedTestCasesChanged?: (tcs: TestCase[]) => void;
}

export default function ProjectTree({ folders, counts: initialCounts, projectId, onRefresh, onCountsChanged, onSelectedTestCasesChanged }: ProjectTreeProps) {
  const router = useRouter();
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<Map<string, SelectionInfo>>(new Map());
  // Mirrors selectedItems so dragstart can read the current selection without an impure state updater.
  const selectedItemsRef = useRef(selectedItems);
  selectedItemsRef.current = selectedItems;
  const [moveError, setMoveError] = useState('');
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  // Per visit by design — a standing preference would live in the store instead.
  const [sort, setSort] = useState<TestCaseSort>(DEFAULT_TEST_CASE_SORT);

  const { counts, loadedTests, loadingFolderIds, failedFolderIds, loadFolder, loadFolders, refreshLoadedFolders } =
    useFolderTestCases(projectId, initialCounts, sort);
  const filter = useTestCaseFilter(projectId, sort);
  // "Showing applied filter results" — not "the box has text in it". Nothing is
  // filtered until Search is pressed, so the initial view stays the lazy tree.
  const isFiltering = filter.applied !== null;

  useEffect(() => {
    onCountsChanged?.(counts);
  }, [counts, onCountsChanged]);

  // The hook reads the sort through a ref (stable callbacks), so a change here
  // must trigger the refetch of every loaded folder itself. Skipped on mount —
  // folders load lazily with the initial sort anyway.
  const sortKey = `${sort.sortBy}:${sort.sortDir}`;
  const sortMountedRef = useRef(false);
  useEffect(() => {
    if (!sortMountedRef.current) {
      sortMountedRef.current = true;
      return;
    }
    void refreshLoadedFolders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortKey]);

  const tcMap = useMemo(() => {
    if (isFiltering && filter.results) {
      const map = new Map<number, TestCase[]>();
      for (const tc of filter.results) {
        if (tc.folderId == null) continue;
        if (!map.has(tc.folderId)) map.set(tc.folderId, []);
        map.get(tc.folderId)!.push(tc);
      }
      return map;
    }
    return loadedTests;
  }, [isFiltering, filter.results, loadedTests]);

  // Search spans the project but this tree is scoped to one suite, so results in
  // another suite's folders have no node to render under. Count what is actually
  // reachable so the panel can own up to the difference.
  const renderedCount = useMemo(() => {
    if (!isFiltering) return 0;
    return folders.reduce((sum, f) => sum + countVisibleTests(f, tcMap), 0);
  }, [isFiltering, folders, tcMap]);

  const handleToggleSelect = useCallback((info: SelectionInfo) => {
    const key = `${info.type}-${info.id}`;

    if (info.type !== 'folder') {
      setSelectedItems(prev => {
        const next = new Map(prev);
        if (next.has(key)) {
          next.delete(key);
          // A folder is marked selected only when *all* of it is. Unticking one
          // child breaks that, so demote the ancestors — otherwise the folder
          // still reads as fully selected and collectTopLevelItems would hand a
          // bulk delete the whole folder, taking the excluded cases with it.
          for (const ancestorId of ancestorChain(folders, info.parentFolderId)) {
            next.delete(`folder-${ancestorId}`);
          }
        } else {
          next.set(key, info);
        }
        return next;
      });
      return;
    }

    const selectedFolder = findFolder(folders, info.id);
    if (!selectedFolder) {
      setSelectedItems(prev => {
        const next = new Map(prev);
        if (next.has(key)) next.delete(key);
        else next.set(key, info);
        return next;
      });
      return;
    }

    // Deselecting never needs data — the branch walk is enough.
    if (selectedItemsRef.current.has(key)) {
      setSelectedItems(prev => {
        const next = new Map(prev);
        for (const item of collectFolderBranchSelections(selectedFolder, tcMap)) {
          next.delete(`${item.type}-${item.id}`);
        }
        for (const ancestorId of ancestorChain(folders, selectedFolder.parentId ?? null)) {
          next.delete(`folder-${ancestorId}`);
        }
        return next;
      });
      return;
    }

    const applySelection = (map: Map<number, TestCase[]>) => {
      setSelectedItems(prev => {
        const next = new Map(prev);
        for (const item of collectFolderBranchSelections(selectedFolder, map)) {
          next.set(`${item.type}-${item.id}`, item);
        }
        return next;
      });
    };

    // While filtering, tcMap *is* the result set. Fetching here would select
    // test cases the filter deliberately excluded and the user cannot see.
    if (isFiltering) {
      applySelection(tcMap);
      return;
    }

    // Selecting a folder means every test case under it, including branches
    // never expanded — so fetch what is missing before building the selection,
    // or the count and every bulk field edit would quietly skip them.
    const branchFolderIds = collectBranchFolderIds(selectedFolder);
    const unloaded = branchFolderIds.filter((id) => !tcMap.has(id));
    if (unloaded.length === 0) {
      applySelection(tcMap);
      return;
    }
    void loadFolders(branchFolderIds).then(applySelection);
  }, [folders, tcMap, isFiltering, loadFolders]);

  const handleDragStart = useCallback((info: SelectionInfo) => {
    const key = `${info.type}-${info.id}`;
    const selected = selectedItemsRef.current;
    // Dragging something that is already selected drags the whole selection; otherwise just it.
    setDragState({ items: selected.has(key) ? [...selected.values()] : [info] });
  }, []);

  const handleDragEnd = useCallback(() => { setDragState(null); setDropTarget(null); setRowDropSlot(null); }, []);
  const handleDragOver = useCallback((folderId: number) => setDropTarget(folderId === -1 ? null : folderId), []);

  // ── Reorder-within-folder (Manual sort only) ─────────────────────────────
  const [rowDropSlot, setRowDropSlot] = useState<{ tcId: number; edge: 'before' | 'after' } | null>(null);

  /**
   * The folder whose rows the current drag may reorder. Deliberately narrow:
   * every dragged item must be a test case from that same folder, and the view
   * must be in Manual sort outside filtering. Anything else — cross-folder
   * drags, folders in the selection, a column sort — keeps the original
   * "drop = move into this folder" semantics.
   */
  const reorderSourceFolderId = useMemo(() => {
    if (sort.sortBy !== 'sequence' || isFiltering || !dragState) return null;
    const first = dragState.items[0];
    if (!first || first.type !== 'tc' || first.parentFolderId == null) return null;
    const allSameFolderTcs = dragState.items.every(
      (i) => i.type === 'tc' && i.parentFolderId === first.parentFolderId,
    );
    return allSameFolderTcs ? first.parentFolderId : null;
  }, [sort.sortBy, isFiltering, dragState]);

  const handleRowDragOver = useCallback((tc: TestCase, edge: 'before' | 'after') => {
    setDropTarget(null);
    setRowDropSlot({ tcId: tc.id, edge });
  }, []);

  const handleRowDrop = useCallback(async (target: TestCase, edge: 'before' | 'after') => {
    const items = dragState?.items ?? [];
    setDragState(null);
    setDropTarget(null);
    setRowDropSlot(null);
    if (target.folderId == null || items.length === 0) return;

    const draggedIds = new Set(items.map((i) => i.id));
    // Dropping a block onto one of its own rows is a no-op, not an error.
    if (draggedIds.has(target.id)) return;

    const tests = loadedTests.get(target.folderId) ?? [];
    // A multi-drag inserts as one block, keeping its current relative order.
    const block = tests.filter((t) => draggedIds.has(t.id));
    const remaining = tests.filter((t) => !draggedIds.has(t.id));
    let insertAt = remaining.findIndex((t) => t.id === target.id);
    if (insertAt === -1) return;
    if (edge === 'after') insertAt += 1;
    const ordered = [...remaining.slice(0, insertAt), ...block, ...remaining.slice(insertAt)];

    setMoveError('');
    try {
      await testCasesApi.reorderFolder(target.folderId, ordered.map((t) => t.id));
    } catch (err: any) {
      setMoveError(err?.message || 'Could not reorder the test cases.');
      return;
    }
    await refreshLoadedFolders([target.folderId]);
  }, [dragState, loadedTests, refreshLoadedFolders]);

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

  // Called by BulkActionBar, which owns the picker and its saving state.
  const handleMultiMove = useCallback(async (targetFolderId: number) => {
    const items = [...selectedItems.values()];
    await moveItems(items, targetFolderId);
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
  }, [selectedItems, moveItems, onRefresh, refreshLoadedFolders]);

  // Folder deletes cascade server-side, so the selection is reduced to branch
  // roots first; the dialog then confirms cases and folders as one action.
  const getBulkDeleteTarget = useCallback((): DeleteTarget => {
    const deleteItems = collectTopLevelItems([...selectedItems.values()], folders);
    return {
      kind: 'cases',
      ids: deleteItems.filter((i) => i.type === 'tc').map((i) => i.id),
      folderIds: deleteItems.filter((i) => i.type === 'folder').map((i) => i.id),
    };
  }, [selectedItems, folders]);

  const handleBulkDeleted = useCallback(async () => {
    const deleteItems = collectTopLevelItems([...selectedItems.values()], folders);
    const hasFolderDelete = deleteItems.some((i) => i.type === 'folder');
    const tcFolderIds = deleteItems
      .filter((i) => i.type === 'tc')
      .map((i) => i.parentFolderId)
      .filter((id): id is number => id != null);
    setSelectedItems(new Map());
    if (hasFolderDelete) {
      onRefresh();
    } else {
      await refreshLoadedFolders(tcFolderIds);
    }
  }, [selectedItems, folders, onRefresh, refreshLoadedFolders]);

  const handleSelectAll = useCallback(() => {
    // When filtering this is now the complete result set rather than the first
    // hundred, so "Select all shown" finally means what it says.
    const visibleTcs = isFiltering
      ? (filter.results ?? [])
      : [...loadedTests.values()].flat();

    // "Shown" is meant literally: every folder currently rendered, and no fetch
    // for folders that are not. While filtering that is the folders holding a
    // match; otherwise the whole tree.
    const visibleFolders: Folder[] = [];
    const walk = (folder: Folder) => {
      if (isFiltering && !folderHasVisibleContent(folder, tcMap)) return;
      visibleFolders.push(folder);
      (folder.children ?? []).forEach(walk);
    };
    folders.forEach(walk);

    setSelectedItems((prev) => {
      const next = new Map(prev);
      for (const folder of visibleFolders) {
        next.set(`folder-${folder.id}`, {
          type: 'folder',
          id: folder.id,
          parentFolderId: folder.parentId ?? null,
        });
      }
      for (const tc of visibleTcs) {
        next.set(`tc-${tc.id}`, { type: 'tc', id: tc.id, parentFolderId: tc.folderId });
      }
      return next;
    });
  }, [isFiltering, filter.results, loadedTests, folders, tcMap]);

  const selectedTcItems = [...selectedItems.values()].filter((item) => item.type === 'tc');

  // Report the selection upward as full objects. Selected test cases are always
  // resolvable here: selection starts from a rendered row, runs through
  // fetch-on-select, or comes from filter results — all of which land in tcMap.
  useEffect(() => {
    if (!onSelectedTestCasesChanged) return;
    const byId = new Map<number, TestCase>();
    for (const tests of tcMap.values()) {
      for (const tc of tests) byId.set(tc.id, tc);
    }
    onSelectedTestCasesChanged(
      [...selectedItems.values()]
        .filter((item) => item.type === 'tc')
        .map((item) => byId.get(item.id))
        .filter((tc): tc is TestCase => tc !== undefined),
    );
  }, [selectedItems, tcMap, onSelectedTestCasesChanged]);
  const tcIds = new Set(selectedTcItems.map((item) => item.id));

  const suiteByFolderId = useMemo(() => {
    const map = new Map<number, number>();
    const walk = (folder: Folder) => {
      map.set(folder.id, folder.testSuiteId);
      (folder.children ?? []).forEach(walk);
    };
    folders.forEach(walk);
    return map;
  }, [folders]);

  // A filter's "select all" is project-wide, so the selection can span suites;
  // the bar then blocks "Add to run…" with the one-suite reason.
  const addToRunCases = useMemo(() => {
    const byId = new Map<number, TestCase>();
    for (const tests of tcMap.values()) {
      for (const tc of tests) byId.set(tc.id, tc);
    }
    return [...selectedItems.values()]
      .filter((item) => item.type === 'tc')
      .map((item) => byId.get(item.id))
      .filter((tc): tc is TestCase => tc !== undefined)
      .map((tc) => ({
        id: tc.id,
        folderId: tc.folderId,
        refId: tc.refId,
        title: tc.title,
        testSuiteId: tc.folder?.testSuiteId ?? (tc.folderId != null ? suiteByFolderId.get(tc.folderId) ?? null : null),
      }));
  }, [selectedItems, tcMap, suiteByFolderId]);
  const selectedFolderCount = selectedItems.size - selectedTcItems.length;

  /**
   * Folders holding a selection without being fully selected themselves.
   *
   * Walking descendants per node would be O(n²); marking each selected item's
   * ancestors is O(selected × depth) and gives the same answer.
   */
  const partialFolderIds = useMemo(() => {
    const partial = new Set<number>();
    for (const item of selectedItems.values()) {
      const from = item.type === 'folder' ? item.parentFolderId : item.parentFolderId;
      for (const ancestorId of ancestorChain(folders, from)) {
        partial.add(ancestorId);
      }
    }
    // A folder that is fully selected shows a tick, not a dash.
    for (const item of selectedItems.values()) {
      if (item.type === 'folder') partial.delete(item.id);
    }
    return partial;
  }, [selectedItems, folders]);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Search & Filter ─────────────────────────────────────────────── */}
      <div className="bg-[var(--card)] rounded-lg border border-[var(--border)]">
        <div className="flex items-center px-2 py-1.5 border-b border-[var(--border)]">
          <span className="text-[var(--caption)] font-semibold text-[var(--ink)]">Search &amp; Filter</span>
        </div>
        <TestCaseFilterPanel
          projectId={projectId}
          draft={filter.draft}
          onDraftChange={filter.setDraft}
          onApply={filter.apply}
          onClear={filter.clear}
          isApplied={isFiltering}
          loading={filter.loading}
        />
      </div>

      {/* ── Test Cases ──────────────────────────────────────────────────── */}
      <div className="bg-[var(--card)] rounded-lg border border-[var(--border)] p-3 min-h-48 flex flex-col">
        {/* Title plus whatever the current filter has to say about the list below it. */}
        <div className="flex items-center gap-2 px-2 py-1.5 mb-1 border-b border-[var(--border)]">
          <span className="text-[var(--caption)] font-semibold text-[var(--ink)]">Test Cases</span>

          <div className="ml-auto order-last shrink-0">
            <TestCaseSortControl value={sort} onChange={setSort} />
          </div>

          {filter.loading && (
            <span className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <Spinner className="w-3 h-3" />
              {filter.total > 0 ? `Loading ${filter.loadedCount} of ${filter.total}…` : 'Searching…'}
            </span>
          )}

          {!filter.loading && filter.error && (
            <span className="text-xs text-[var(--destructive)]">{filter.error}</span>
          )}

          {!filter.loading && !filter.error && isFiltering && (
            <span className="text-xs text-[var(--muted-foreground)]">
              · {renderedCount} result{renderedCount === 1 ? '' : 's'}
              {/* Search is project-wide but this tree is scoped to one suite, so
                  matches elsewhere have no node to render under. Say so rather
                  than letting the count disagree with what is on screen. */}
              {filter.total > renderedCount && (
                <> in this suite · {filter.total - renderedCount} in other suites</>
              )}
              {filter.capped && <> — showing the first {filter.loadedCount}; add a filter to narrow this</>}
            </span>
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
          dragState={dragState}
          dropTarget={dropTarget}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          reorderSourceFolderId={reorderSourceFolderId}
          rowDropSlot={rowDropSlot}
          onRowDragOver={handleRowDragOver}
          onRowDrop={handleRowDrop}
          selectedItems={selectedItems}
          partialFolderIds={partialFolderIds}
          onToggleSelect={handleToggleSelect}
          onImportComplete={setImportSummary}
          isFiltering={isFiltering}
        />
      ))}

      {/* One bar for both kinds of selection — it reports each separately and
          delegates move/delete here, since folder operations cascade server-side
          and must be reduced to branch roots first. */}
      <BulkActionBar
        selectedIds={tcIds}
        folderCount={selectedFolderCount}
        onClear={() => setSelectedItems(new Map())}
        onSelectAll={handleSelectAll}
        onRefresh={() => { void refreshLoadedFolders(); }}
        onBulkMove={handleMultiMove}
        getDeleteTarget={getBulkDeleteTarget}
        onBulkDeleted={handleBulkDeleted}
        projectId={projectId}
        addToRunCases={addToRunCases}
      />
      </div>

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

/** Results this tree can actually render — the suite's folders only. */
function countVisibleTests(folder: Folder, tcMap: Map<number, TestCase[]>): number {
  const own = (tcMap.get(folder.id) ?? []).length;
  return (folder.children ?? []).reduce((sum, child) => sum + countVisibleTests(child, tcMap), own);
}

/**
 * The same roll-up over the direct-count map rather than loaded test cases, so a
 * collapsed branch still reports what is inside it.
 *
 * `rollUpFolderCounts` in `@/lib/folder-counts` does this for a whole tree; here
 * only one branch is ever asked about, and doing it per node keeps the count in
 * step with the folder object this row was handed.
 */
function rollUpDirectCounts(folder: Folder, counts: Record<number, number>): number {
  const own = counts[folder.id] ?? 0;
  return (folder.children ?? []).reduce((sum, child) => sum + rollUpDirectCounts(child, counts), own);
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
/** Every folder id at or above `folderId`, nearest first. */
function ancestorChain(folders: Folder[], folderId: number | null): number[] {
  const chain: number[] = [];
  let current = folderId != null ? findFolder(folders, folderId) : null;
  while (current) {
    chain.push(current.id);
    current = current.parentId != null ? findFolder(folders, current.parentId) : null;
  }
  return chain;
}

/** Every folder id in this branch, the root itself included. */
function collectBranchFolderIds(folder: Folder): number[] {
  return [folder.id, ...(folder.children ?? []).flatMap(collectBranchFolderIds)];
}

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
