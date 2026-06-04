'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, FolderPlus, Sparkles, Circle, Bot, Wrench, Ban, HelpCircle, AlertTriangle } from 'lucide-react';
import type { Folder, TestCase } from '@/types';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import FolderForm from '@/components/folders/FolderForm';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import { PRIORITY_OPTIONS } from '@/lib/priority-options';
import type { Tag } from '@/types';
import { useAppStore } from '@/store';

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', icon: Circle },
  { value: 'active', label: 'Active', icon: Circle },
  { value: 'deprecated', label: 'Deprecated', icon: Circle },
] as const;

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

const BULK_COVERAGE_OPTIONS = [
  { value: 'manual', label: 'Manual', icon: Circle },
  { value: 'auto', label: 'Auto', icon: Bot },
  { value: 'modified', label: 'Modified', icon: Wrench },
  { value: 'skipped', label: 'Skipped', icon: Ban },
  { value: 'other', label: 'Other', icon: HelpCircle },
] as const;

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

        <Link
          href={`/projects/${projectId}/test-cases/${tc.id}`}
          className="flex items-center gap-3 flex-1 min-w-0"
        >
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
        </Link>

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

          {/* Split view button on hover */}
          <button
            title="Open in split view"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); openSplitView(tc.id); }}
            className="hidden group-hover:flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded ml-1"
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
             ? 'bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]'
             : isFolderSelected
             ? 'bg-[var(--accent)]/10'
             : isSelected
             ? 'bg-[var(--accent)]/10'
             : 'hover:bg-[var(--surface-300)]',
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

        {/* Chevron */}
        <span className="w-4 h-4 flex items-center justify-center shrink-0 text-[var(--muted-foreground)]">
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
          className={cn('w-4 h-4 shrink-0', isSelected ? 'text-[var(--accent)]' : 'text-[var(--gold)]')}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
        </svg>

        <Link
          href={`/projects/${projectId}/folders/${folder.id}`}
          onClick={(e) => e.stopPropagation()}
          className={cn('flex-1 text-sm font-medium hover:underline underline-offset-2', isSelected ? 'text-[var(--accent)]' : 'text-[var(--foreground)]')}
        >
          {folder.name}
        </Link>

        {/* Status indicators */}
          {importing && <span className="text-xs text-[var(--accent)] opacity-100">Importing...</span>}
          {exporting && <span className="text-xs text-[var(--accent)] opacity-100">Exporting...</span>}

        {/* Test count on hover */}
        {!importing && !exporting && (
          <span className="text-xs text-[var(--muted-foreground)] opacity-0 group-hover:opacity-100 transition-opacity">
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

          {/* New subfolder */}
          <button
            title="New subfolder"
            onClick={() => { setCreatingChild(true); setExpanded(true); }}
            className="flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded"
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
            className="flex items-center p-1 text-[var(--muted-foreground)] hover:text-[var(--accent)] rounded"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </Link>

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
  testCases: TestCase[];
  projectId: number;
  testSuiteId?: number;
  onRefresh: () => void;
}

export default function ProjectTree({ folders, testCases, projectId, testSuiteId, onRefresh }: ProjectTreeProps) {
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
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [coveragePickerOpen, setCoveragePickerOpen] = useState(false);
  const [coverageSaving, setCoverageSaving] = useState(false);
  const [coverageValue, setCoverageValue] = useState('manual');
  const [priorityPickerOpen, setPriorityPickerOpen] = useState(false);
  const [priorityValue, setPriorityValue] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [prioritySaving, setPrioritySaving] = useState(false);
  const [statusPickerOpen, setStatusPickerOpen] = useState(false);
  const [statusValue, setStatusValue] = useState('draft');
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusUpdateSuccess, setStatusUpdateSuccess] = useState(false);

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

  const handleBulkDelete = useCallback(async () => {
    setBulkDeleting(true);
    try {
      for (const item of selectedItems.values()) {
        if (item.type === 'tc') {
          await testCasesApi.delete(item.id);
        } else {
          await foldersApi.delete(projectId, item.id);
        }
      }
      setSelectedItems(new Map());
      setBulkDeleteConfirmOpen(false);
      onRefresh();
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedItems, projectId, onRefresh]);

  const selectedTcItems = [...selectedItems.values()].filter((item) => item.type === 'tc');
  const selectedCoverageOption = BULK_COVERAGE_OPTIONS.find((o) => o.value === coverageValue) ?? BULK_COVERAGE_OPTIONS[0];
  const selectedPriorityOption = PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? PRIORITY_OPTIONS[1];

  const handleBulkCoverageUpdate = useCallback(async () => {
    if (selectedTcItems.length === 0) return;
    setCoverageSaving(true);
    try {
      for (const item of selectedTcItems) {
        await testCasesApi.update(item.id, { automationTestCoverage: coverageValue });
      }
      setCoveragePickerOpen(false);
      setSelectedItems(new Map());
      onRefresh();
    } finally {
      setCoverageSaving(false);
    }
  }, [coverageValue, onRefresh, selectedTcItems]);

  const handleBulkPriorityUpdate = useCallback(async () => {
    if (selectedTcItems.length === 0) return;
    setPrioritySaving(true);
    try {
      for (const item of selectedTcItems) {
        await testCasesApi.update(item.id, { priority: priorityValue });
      }
      setPriorityPickerOpen(false);
      setSelectedItems(new Map());
      onRefresh();
    } catch (err) {
      console.error('Bulk priority update failed:', err);
      setPriorityPickerOpen(false);
    } finally {
      setPrioritySaving(false);
    }
  }, [priorityValue, onRefresh, selectedTcItems]);

  const handleBulkStatusUpdate = useCallback(async () => {
    if (selectedTcItems.length === 0) return;
    setStatusSaving(true);
    try {
      for (const item of selectedTcItems) {
        await testCasesApi.update(item.id, { status: statusValue as 'draft' | 'active' | 'deprecated' });
      }
      setStatusPickerOpen(false);
      setSelectedItems(new Map());
      setStatusUpdateSuccess(true);
      setTimeout(() => setStatusUpdateSuccess(false), 2000);
      onRefresh();
    } catch (err) {
      console.error('Bulk status update failed:', err);
    } finally {
      setStatusSaving(false);
    }
  }, [statusValue, onRefresh, selectedTcItems]);

  return (
    <div className="flex flex-col">
      {/* Tree header */}
      <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-[var(--border)]">
        {selectedFolder ? (
          <div className="flex items-center gap-2 text-sm">
            <button
              onClick={() => setSelectedFolderId(null)}
              className="flex items-center gap-1 font-medium text-[var(--accent)] hover:text-[var(--destructive)]"
            >
              <ChevronLeft className="size-3.5" />
              All
            </button>
            <span className="text-[var(--muted-foreground)]">/</span>
            <span className="text-[var(--foreground)] font-medium">{selectedFolder.name}</span>
            <span className="text-[var(--muted-foreground)] text-xs">
              ({selectedTests.length} test{selectedTests.length !== 1 ? 's' : ''})
            </span>
          </div>
        ) : (
          <span className="text-[var(--caption)] font-semibold text-[var(--ink)]">Folders</span>
        )}

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setCreatingRoot(true)}
            variant="subtle"
            size="xs"
            className="text-[var(--accent)] hover:text-[var(--destructive)]"
          >
            <FolderPlus className="size-3.5" />
            New Folder
          </Button>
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

      {/* Root folder creation form */}
      {creatingRoot && (
        <div className="px-2 py-2 mb-1 border-b border-[var(--border)]">
          <FolderForm
            projectId={projectId}
            testSuiteId={testSuiteId}
            onSuccess={() => { onRefresh(); setCreatingRoot(false); }}
            onCancel={() => setCreatingRoot(false)}
          />
        </div>
      )}

      {/* Empty state */}
      {folders.length === 0 && !creatingRoot && (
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
          <p className="text-xs text-[var(--muted-foreground)] mt-1">Click "New Folder" above to get started</p>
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
        <div className="sticky bottom-0 z-20 flex items-center gap-3 px-3 py-2 bg-[var(--surface-300)]/85 backdrop-blur-sm border-t border-[var(--border-medium)] rounded-b-lg mt-1 shadow-[0_-8px_20px_rgba(0,0,0,0.08)]">
          <span className="text-sm font-medium text-[var(--accent)] flex-1 flex items-center gap-2">
            {statusUpdateSuccess ? (
              <>
                <svg className="w-4 h-4 text-[#1f8a65]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Updated!
              </>
            ) : (
              `${selectedItems.size} item${selectedItems.size !== 1 ? 's' : ''} selected`
            )}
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
            variant="outline"
            onClick={() => setPriorityPickerOpen(true)}
            disabled={selectedTcItems.length === 0}
            title={selectedTcItems.length === 0 ? 'Select at least one test case' : undefined}
          >
            <AlertTriangle className="size-3.5" />
            Priority…
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => setCoveragePickerOpen(true)}
            disabled={selectedTcItems.length === 0}
            title={selectedTcItems.length === 0 ? 'Select at least one test case' : undefined}
          >
            Coverage…
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => setStatusPickerOpen(true)}
            disabled={selectedTcItems.length === 0}
            title={selectedTcItems.length === 0 ? 'Select at least one test case' : undefined}
          >
            <Circle className="size-3.5" />
            Status…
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

      <Modal
        open={coveragePickerOpen}
        onClose={() => setCoveragePickerOpen(false)}
        title={`Set coverage for ${selectedTcItems.length} test case${selectedTcItems.length !== 1 ? 's' : ''}`}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Automation Test Coverage</label>
            <Select value={coverageValue} onValueChange={(value) => setCoverageValue(value as any)}>
              <SelectTrigger className="h-9 w-full bg-[var(--background)]">
                <SelectValue>
                  <span className="inline-flex items-center gap-2">
                    <selectedCoverageOption.icon className="size-4 text-[var(--muted-foreground)]" />
                    <span>{selectedCoverageOption.label}</span>
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {BULK_COVERAGE_OPTIONS.map((option) => (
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
            <Button variant="secondary" onClick={() => setCoveragePickerOpen(false)} disabled={coverageSaving}>Cancel</Button>
            <Button onClick={handleBulkCoverageUpdate} disabled={coverageSaving || selectedTcItems.length === 0}>
              {coverageSaving ? 'Updating…' : 'Update Coverage'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={priorityPickerOpen}
        onClose={() => setPriorityPickerOpen(false)}
        title={`Set priority for ${selectedTcItems.length} test case${selectedTcItems.length !== 1 ? 's' : ''}`}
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
            <Button onClick={handleBulkPriorityUpdate} disabled={prioritySaving || selectedTcItems.length === 0}>
              {prioritySaving ? 'Updating…' : 'Update Priority'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={statusPickerOpen}
        onClose={() => setStatusPickerOpen(false)}
        title={`Set status for ${selectedTcItems.length} test case${selectedTcItems.length !== 1 ? 's' : ''}`}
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
                {STATUS_OPTIONS.map((option) => (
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
            <Button
              onClick={handleBulkStatusUpdate}
              disabled={statusSaving || selectedTcItems.length === 0}
            >
              {statusSaving ? 'Updating…' : 'Update Status'}
            </Button>
          </div>
        </div>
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
        <div className="py-8 text-center text-sm text-[var(--muted-foreground)]">Loading folders…</div>
      ) : (
        <div className="border border-[var(--border)] rounded-lg overflow-hidden max-h-72 overflow-y-auto">
          {flatFolders.length === 0 && (
            <div className="py-6 text-center text-sm text-[var(--muted-foreground)]">No folders available.</div>
          )}
          {flatFolders.map(({ folder, depth }) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelected(folder.id)}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors',
                selected === folder.id
                  ? 'bg-[#f54e00]/10 text-[#f54e00]'
                  : 'hover:bg-[#ebeae5] text-[#26251e]',
              )}
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <svg
                className={cn('w-4 h-4 shrink-0', selected === folder.id ? 'text-[#f54e00]' : 'text-[#c08532]')}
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
          className="px-3 py-1.5 text-sm rounded-md border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-300)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => selected !== null && onConfirm(selected)}
          disabled={selected === null || saving}
          className="px-3 py-1.5 text-sm rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] hover:text-[var(--destructive)] disabled:opacity-50"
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
