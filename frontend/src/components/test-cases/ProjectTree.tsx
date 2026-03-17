'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import type { Folder, TestCase } from '@/types';
import Badge from '@/components/ui/badge';
import FolderForm from '@/components/folders/FolderForm';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { tagsApi } from '@/lib/api/tags';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { injectTagsIntoContent } from '@/lib/gherkin';
import type { Tag } from '@/types';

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
}: {
  tc: TestCase;
  projectId: number;
  depth: number;
  onRefresh: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
        className="flex items-center gap-3 py-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-800 group"
        style={{ paddingLeft: `${depth * 20 + 28}px` }}
      >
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

          {/* Delete button on hover */}
          <button
            title="Delete test case"
            onClick={() => setConfirmOpen(true)}
            className="hidden group-hover:flex items-center p-1 text-gray-400 hover:text-red-500 rounded ml-1"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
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
}: {
  folder: Folder;
  tcMap: Map<number, TestCase[]>;
  projectId: number;
  depth: number;
  selectedFolderId: number | null;
  onSelectFolder: (id: number | null) => void;
  onRefresh: () => void;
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

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setImporting(true);
    setImportError('');
    try {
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
        }
      }
      onRefresh();
      setExpanded(true);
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
        className={cn(
          'flex items-center gap-2 py-1.5 rounded-md cursor-pointer group select-none',
          isSelected ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-gray-50 dark:hover:bg-gray-800',
        )}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
        onClick={() => {
          setExpanded((v) => !v);
          onSelectFolder(isSelected ? null : folder.id);
        }}
      >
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
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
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
            />
          ))}

          {/* Test cases */}
          {visibleTests.map((tc) => (
            <TestCaseRow key={tc.id} tc={tc} projectId={projectId} depth={depth} onRefresh={onRefresh} />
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
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [creatingRoot, setCreatingRoot] = useState(false);

  const tcMap = new Map<number, TestCase[]>();
  for (const tc of testCases) {
    if (!tcMap.has(tc.folderId)) tcMap.set(tc.folderId, []);
    tcMap.get(tc.folderId)!.push(tc);
  }

  const selectedFolder = selectedFolderId ? findFolder(folders, selectedFolderId) : null;
  const selectedTests = selectedFolderId ? (tcMap.get(selectedFolderId) ?? []) : [];

  return (
    <div className="flex flex-col">
      {/* Tree header */}
      <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-gray-100 dark:border-gray-800">
        {selectedFolder ? (
          <div className="flex items-center gap-2 text-sm">
            <button
              onClick={() => setSelectedFolderId(null)}
              className="flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-medium"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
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

        <button
          onClick={() => setCreatingRoot(true)}
          className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h4a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
          </svg>
          New Folder
        </button>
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
        />
      ))}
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
