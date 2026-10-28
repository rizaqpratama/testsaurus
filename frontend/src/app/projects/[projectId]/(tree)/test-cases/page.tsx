'use client';

import { useState, useEffect, useRef } from 'react';
import { Download, Plus, Sparkles } from 'lucide-react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { foldersApi } from '@/lib/api/folders';
import { projectsApi } from '@/lib/api/projects';
import { testSuitesApi } from '@/lib/api/test-suites';
import { downloadTestCases, type ExportFormat } from '@/lib/test-case-export';
import { useAppStore } from '@/store';
import type { Folder, TestCase } from '@/types';
import ProjectTree from '@/components/test-cases/ProjectTree';
import GherkinIssuesPanel from '@/components/test-cases/GherkinIssuesPanel';
import GenerateFromJiraModal from '@/components/ai/GenerateFromJiraModal';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';

export default function TestCasesPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const { selectedTestSuiteIds } = useAppStore();

  const [folders, setFolders] = useState<Folder[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [projectName, setProjectName] = useState('Project');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  // Mirror of the tree's selection — the tree owns it, this only feeds Export.
  const [selectedTcs, setSelectedTcs] = useState<TestCase[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const handler = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [exportOpen]);

  const handleExport = (format: ExportFormat) => {
    downloadTestCases(selectedTcs, format);
    // The selection stays — exporting is a read, not an action that should
    // clear the user's working set.
    setExportOpen(false);
  };

  const load = async () => {
    setLoading(true);
    setError(false);
    try {
      // Determine selected suite
      let suiteId: number | undefined = selectedTestSuiteIds[projectId];
      if (!suiteId) {
        const suitesRes = await testSuitesApi.list(projectId);
        const defaultSuite = suitesRes.data.find((s) => s.isDefault);
        suiteId = defaultSuite?.id;
      }
      const [foldersRes, countsRes, projectRes] = await Promise.all([
        foldersApi.getTree(projectId, suiteId),
        foldersApi.getTestCaseCounts(projectId),
        // Falls back to the "Project" placeholder rather than failing the whole page.
        projectsApi.get(projectId).catch(() => null),
      ]);
      setFolders(foldersRes.data);
      setCounts(countsRes.data);
      if (projectRes?.data?.name) setProjectName(projectRes.data.name);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectId, selectedTestSuiteIds]);

  const suiteId = selectedTestSuiteIds[projectId];
  const totalTestCases = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">{projectName}</h1>
          {!loading && !error && (
            <p className="text-sm text-[var(--muted-foreground)]">
              {totalTestCases} test case{totalTestCases !== 1 ? 's' : ''} across{' '}
              {folders.length} folder{folders.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative" ref={exportRef}>
            <Button
              size="sm"
              variant="secondary"
              disabled={selectedTcs.length === 0}
              title={selectedTcs.length === 0 ? 'Select test cases to export' : undefined}
              onClick={() => setExportOpen((v) => !v)}
            >
              <Download className="size-3.5" />
              Export
            </Button>
            {exportOpen && (
              <div className="absolute right-0 top-full mt-1 z-50 w-40 rounded-md border border-[var(--border)] bg-[var(--popover)] shadow-lg py-1">
                <button
                  type="button"
                  className="w-full px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                  onClick={() => handleExport('csv')}
                >
                  CSV (.csv)
                </button>
                <button
                  type="button"
                  className="w-full px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] dark:hover:bg-[var(--background)] hover:text-[var(--foreground)] text-left"
                  onClick={() => handleExport('yaml')}
                >
                  YAML (.yaml)
                </button>
              </div>
            )}
          </div>
          <Link href={`/projects/${projectId}/cucumber-import`}>
            <Button size="sm" variant="secondary">Import from Cucumber Studio</Button>
          </Link>
          {/* Sits with its peers rather than inside the tree — it creates test
              cases for the project, like the two buttons either side of it. */}
          <Button size="sm" variant="secondary" onClick={() => setGenerateOpen(true)}>
            <Sparkles className="size-3.5" />
            Generate
          </Button>
          <Link href={`/projects/${projectId}/test-cases/new`}>
            <Button size="sm" variant="cta">
              <Plus className="size-3.5" />
              New Test Case
            </Button>
          </Link>
        </div>
      </div>

      {!loading && !error && <GherkinIssuesPanel projectId={projectId} />}

      {loading ? (
        <div className="bg-[var(--card)] rounded-lg border border-[var(--border)] p-3 min-h-48 flex justify-center items-center">
          <Spinner />
        </div>
      ) : error ? (
        <div className="bg-[var(--card)] rounded-lg border border-[var(--border)] p-3 min-h-48 flex justify-center items-center text-sm text-red-600">
          Failed to load test cases.
        </div>
      ) : (
        /* ProjectTree renders its own pair of cards — the filter controls and
           the tree are one state machine, so they stay in one component. */
        <ProjectTree
          folders={folders}
          counts={counts}
          projectId={projectId}
          onRefresh={load}
          onCountsChanged={setCounts}
          onSelectedTestCasesChanged={setSelectedTcs}
        />
      )}

      <GenerateFromJiraModal
        open={generateOpen}
        onClose={() => { setGenerateOpen(false); load(); }}
        projectId={projectId}
      />
    </div>
  );
}
